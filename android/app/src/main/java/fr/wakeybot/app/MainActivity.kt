package fr.wakeybot.app

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Quiz
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.SportsEsports
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.LocalTextStyle
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.graphics.Color
import androidx.core.view.WindowCompat
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.graphics.vector.ImageVector
import coil3.ImageLoader
import coil3.compose.setSingletonImageLoaderFactory
import coil3.request.crossfade
import coil3.svg.SvgDecoder
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

// Les écrans de l'app (comme les pages du site)
sealed class Screen {
    data object Home : Screen()
    data object Guides : Screen()
    data object Qcm : Screen()
    data object Favorites : Screen()
    data object Search : Screen()
    data class Subject(val key: String) : Screen()
    data class Topic(val subject: String, val id: String) : Screen()
    data class Quiz(val subject: String) : Screen()
    data class Guide(val key: String) : Screen()
    data class Game(val guide: String, val slug: String) : Screen()
    data class ModePage(val guide: String, val slug: String, val mode: String) : Screen()
    data class MapPage(val guide: String, val key: String) : Screen()
    data object Politique : Screen()
    data class PartiPage(val id: String) : Screen()
}

class Nav {
    val stack = mutableStateListOf<Screen>(Screen.Home)
    init { W.nav = this }            // l'univers (couleurs, polices) suit l'écran affiché
    val top get() = stack.last()
    fun go(s: Screen) { stack.add(s) }
    fun tab(s: Screen) { stack.clear(); stack.add(s) }
    fun back(): Boolean = if (stack.size > 1) { stack.removeAt(stack.size - 1); true } else false
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            // images des guides (SVG du site) : gardées en cache sur le téléphone
            setSingletonImageLoaderFactory { ctx -> ImageLoader.Builder(ctx).components { add(SvgDecoder.Factory()) }.crossfade(true).build() }
            MaterialTheme(colorScheme = darkColorScheme(primary = W.sun, background = W.bg, surface = W.night, onSurface = W.text, onBackground = W.text)) {
                App()
            }
        }
    }
}

@Composable
fun App() {
    val ctx = LocalContext.current
    var content by remember { mutableStateOf<Content?>(null) }
    var news by remember { mutableStateOf<News?>(null) }
    val prefs = remember { Prefs(ctx) }
    val nav = remember { Nav() }
    LaunchedEffect(Unit) {
        val c = withContext(Dispatchers.IO) { Repo.load(ctx) }
        content = c
        withContext(Dispatchers.IO) { Repo.update(ctx, c.hash) }?.let { content = it } // nouvelles fiches : en arrière-plan
    }
    LaunchedEffect(Unit) {                                // actualités : celles gardées, puis les fraîches toutes les 10 min
        news = withContext(Dispatchers.IO) { NewsRepo.cached(ctx) }
        while (true) {
            withContext(Dispatchers.IO) { NewsRepo.fetch(ctx) }?.let { news = it }
            delay(10 * 60 * 1000L)
        }
    }
    BackHandler(enabled = nav.stack.size > 1) { nav.back() }
    val view = LocalView.current
    val light = W.pal.light
    SideEffect {                                          // icônes de la barre d'état sombres sur les univers clairs
        (view.context as? android.app.Activity)?.window?.let { WindowCompat.getInsetsController(it, view).isAppearanceLightStatusBars = light; WindowCompat.getInsetsController(it, view).isAppearanceLightNavigationBars = light }
    }
    val c = content
    Scaffold(
        containerColor = W.bg,
        bottomBar = {
            NavigationBar(containerColor = W.night) {
                val top = nav.stack.first()
                fun item(s: Screen, icon: ImageVector, label: String) = Triple(s, icon, label)
                for ((s, icon, label) in listOf(
                    item(Screen.Home, Icons.Filled.Home, "Cours"), item(Screen.Guides, Icons.Filled.SportsEsports, "Guides"),
                    item(Screen.Qcm, Icons.Filled.Quiz, "QCM"), item(Screen.Search, Icons.Filled.Search, "Chercher"), item(Screen.Favorites, Icons.Filled.Star, "Favoris"),
                )) {
                    NavigationBarItem(
                        selected = top == s, onClick = { nav.tab(s) }, icon = { Icon(icon, contentDescription = label) }, label = { Text(label) },
                        colors = NavigationBarItemDefaults.colors(selectedIconColor = if (W.pal.light) Color.White else W.onSun, indicatorColor = W.sun, selectedTextColor = W.sun, unselectedIconColor = W.muted, unselectedTextColor = W.muted),
                    )
                }
            }
        },
    ) { pad ->
        Box(Modifier.fillMaxSize().background(W.bg).padding(pad)) {
            if (c == null) {
                CircularProgressIndicator(Modifier.align(Alignment.Center), color = W.sun)
            } else {
                val open: (String) -> Unit = { url -> runCatching { ctx.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } }
                Screens(c, nav, prefs, open, news)
            }
        }
    }
}

@Composable
fun Screens(c: Content, nav: Nav, prefs: Prefs, open: (String) -> Unit, news: News? = null) {
    CompositionLocalProvider(LocalContentColor provides W.text, LocalTextStyle provides W.body) {
        Box(Modifier.fillMaxSize().background(W.bg).seyes(W.pal == CAHIER)) { ScreenOf(c, nav, prefs, open, news) }   // le cahier Seyès derrière les cours
    }
}

@Composable
private fun ScreenOf(c: Content, nav: Nav, prefs: Prefs, open: (String) -> Unit, news: News?) {
    when (val s = nav.top) {
        Screen.Home -> HomeScreen(c, nav, news, open)
        Screen.Guides -> GuidesScreen(c, nav)
        Screen.Qcm -> QcmHome(c, nav, prefs)
        Screen.Favorites -> FavoritesScreen(c, nav, prefs)
        Screen.Search -> SearchScreen(c, nav)
        is Screen.Subject -> SubjectScreen(c, nav, s.key)
        is Screen.Topic -> TopicScreen(c, nav, prefs, s.subject, s.id)
        is Screen.Quiz -> QuizScreen(c, nav, prefs, s.subject)
        is Screen.Guide -> GuideScreen(c, nav, s.key)
        is Screen.Game -> GameScreen(c, nav, open, s.guide, s.slug)
        is Screen.ModePage -> ModeScreen(c, nav, open, s.guide, s.slug, s.mode)
        is Screen.MapPage -> MapScreen(c, nav, open, s.guide, s.key)
        Screen.Politique -> PolitiqueScreen(c, nav, open)
        is Screen.PartiPage -> PartiScreen(c, nav, open, s.id)
    }
}

/** Liens des guides (« cod:black-ops-2/origins#quete », « mc:index »…) et des cours (« reseau:ports ») */
fun follow(c: Content, nav: Nav, open: (String) -> Unit, link: String, fromGuide: String? = null) {
    if (link.startsWith("http")) { open(link); return }
    val (pfx, rest0) = if (link.contains(':')) link.substringBefore(':') to link.substringAfter(':') else (fromGuide ?: "") to link
    val rest = rest0.substringBefore('#')
    c.subject(pfx)?.let { s -> s.topics.firstOrNull { it.id == rest }?.let { nav.go(Screen.Topic(s.key, it.id)); return } }
    val g = c.guide(pfx) ?: c.guides.firstOrNull { it.prefix == pfx }
    if (g == null) return
    val parts = rest.split('/')
    val game = g.game(parts[0])
    when {
        game == null -> nav.go(Screen.Guide(g.key))
        parts.size == 1 -> nav.go(Screen.Game(g.key, game.slug))
        game.modes.any { it.id == parts[1] } -> nav.go(Screen.ModePage(g.key, game.slug, parts[1]))
        g.maps.containsKey("${game.slug}/${parts[1]}") -> nav.go(Screen.MapPage(g.key, "${game.slug}/${parts[1]}"))
        else -> nav.go(Screen.Game(g.key, game.slug))
    }
}

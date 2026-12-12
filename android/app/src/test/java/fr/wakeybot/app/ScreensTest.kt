package fr.wakeybot.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.Modifier
import androidx.compose.material3.darkColorScheme
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.github.takahirom.roborazzi.captureRoboImage
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

// Captures des écrans principaux (sans téléphone) : la CI les publie sur la branche android-captures.
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi")
class ScreensTest {
    @get:Rule val rule = createComposeRule()
    private val content by lazy { parseContent(File("../../site/app/content.json").readText()) }

    private fun shot(name: String, vararg stack: Screen) {
        val nav = Nav()
        nav.stack.clear()
        nav.stack.addAll(stack)
        val prefs = Prefs(ApplicationProvider.getApplicationContext())
        rule.setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = W.sun, background = W.bg, surface = W.night)) {
                Box(Modifier.fillMaxSize().background(W.bg)) { Screens(content, nav, prefs, open = {}) }
            }
        }
        rule.onRoot().captureRoboImage("build/captures/$name.png")
    }

    @Test fun accueil() = shot("1-accueil", Screen.Home)
    @Test fun matiere() = shot("2-matiere", Screen.Home, Screen.Subject("maths"))
    @Test fun fiche() = shot("3-fiche", Screen.Home, Screen.Subject("maths"), Screen.Topic("maths", content.subject("maths")!!.topics.first().id))
    @Test fun qcm() = shot("4-qcm", Screen.Qcm, Screen.Quiz("reseau"))
    @Test fun guides() = shot("5-guides", Screen.Guides)
    @Test fun jeu() = shot("6-jeu", Screen.Guides, Screen.Guide("cod"), Screen.Game("cod", "black-ops-2"))
    @Test fun carte() = shot("7-carte", Screen.Guides, Screen.MapPage("cod", "black-ops-2/origins"))
    @Test fun recherche() = shot("8-recherche", Screen.Search)
    @Test fun politique() = shot("9-politique", Screen.Home, Screen.Politique)
    @Test fun parti() = shot("10-parti", Screen.Home, Screen.Politique, Screen.PartiPage(content.politique!!.partis.first().id))
}

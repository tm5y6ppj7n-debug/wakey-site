package fr.wakeybot.proximite;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import net.md_5.bungee.api.ChatMessageType;
import net.md_5.bungee.api.chat.TextComponent;
import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.Location;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.ConsoleCommandSender;
import org.bukkit.command.TabCompleter;
import org.bukkit.configuration.file.YamlConfiguration;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

import java.io.File;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * Wakey Proximité : le chat de proximité Minecraft sur Discord.
 *
 * Toutes les secondes, le plugin envoie au bot Wakey la position des joueurs qui ont lié leur compte Discord
 * (monde, x, y, z et identifiant Discord, rien d'autre) ; Wakey met dans le même salon vocal ceux qui sont proches.
 *
 * Vie privée : les liens « joueur ↔ compte Discord » sont gardés ICI, dans plugins/WakeyProximite/liens.yml, pas chez
 * Wakey. Wakey ne garde ni les positions ni les pseudos et n'écrit rien dans un journal. Les joueurs Bedrock qui
 * passent par Geyser/Floodgate sont des joueurs comme les autres pour ce plugin.
 */
public final class WakeyProximite extends JavaPlugin implements TabCompleter {

    private static final Pattern CODE = Pattern.compile("^[A-Za-z0-9]{6}$");
    private static final Pattern KEY = Pattern.compile("^wk_\\d{17,20}_[\\w-]{32}$");
    private static final String P = ChatColor.DARK_AQUA + "[Wakey] " + ChatColor.RESET;

    private final Gson gson = new Gson();
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final Map<UUID, String> links = new ConcurrentHashMap<>();          // joueur → identifiant Discord
    private final Map<String, UUID> pendingCodes = new ConcurrentHashMap<>();   // code tapé en jeu → joueur
    private final Map<UUID, Integer> near = new ConcurrentHashMap<>();          // combien de joueurs on entend
    private final AtomicBoolean sending = new AtomicBoolean(false);
    private File linksFile;
    private BukkitTask task;
    private volatile long lastOk = 0;
    private volatile String lastError = null;
    private volatile int radius = 0;
    private volatile String lobby = null;
    private boolean warned = false;

    @Override
    public void onEnable() {
        saveDefaultConfig();
        linksFile = new File(getDataFolder(), "liens.yml");
        loadLinks();
        if (getCommand("wakey") != null) {
            getCommand("wakey").setExecutor(this);
            getCommand("wakey").setTabCompleter(this);
        }
        start();
        if (getConfig().getString("cle", "").isEmpty()) {
            getLogger().info("Pas encore de clé : génère-la dans le tableau de bord Wakey (onglet Minecraft), puis tape « wakey cle TA_CLE » ici.");
        }
    }

    @Override
    public void onDisable() {
        if (task != null) task.cancel();
        saveLinks();
    }

    private void start() {
        if (task != null) task.cancel();
        long every = Math.max(1, Math.min(10, getConfig().getInt("intervalle-secondes", 1))) * 20L;
        task = Bukkit.getScheduler().runTaskTimer(this, this::tick, 40L, every);
    }

    /* ---------- liens joueur ↔ Discord (sur ce serveur seulement) ---------- */

    private void loadLinks() {
        links.clear();
        YamlConfiguration y = YamlConfiguration.loadConfiguration(linksFile);
        for (String k : y.getKeys(false)) {
            try {
                String d = y.getString(k, "");
                if (d.matches("\\d{17,20}")) links.put(UUID.fromString(k), d);
            } catch (IllegalArgumentException ignored) { /* ligne abîmée */ }
        }
    }

    private void saveLinks() {
        YamlConfiguration y = new YamlConfiguration();
        y.options().header("Liens joueur Minecraft (UUID) → compte Discord, pour le chat de proximité Wakey. Gardés sur ce serveur seulement.");
        for (Map.Entry<UUID, String> e : links.entrySet()) y.set(e.getKey().toString(), e.getValue());
        try {
            if (!getDataFolder().exists()) getDataFolder().mkdirs();
            y.save(linksFile);
        } catch (IOException e) {
            getLogger().warning("liens.yml non enregistré : " + e.getMessage());
        }
    }

    private void saveLinksLater() {
        Map<UUID, String> copy = new HashMap<>(links);
        Bukkit.getScheduler().runTaskAsynchronously(this, () -> {
            YamlConfiguration y = new YamlConfiguration();
            y.options().header("Liens joueur Minecraft (UUID) → compte Discord, pour le chat de proximité Wakey. Gardés sur ce serveur seulement.");
            for (Map.Entry<UUID, String> e : copy.entrySet()) y.set(e.getKey().toString(), e.getValue());
            try {
                if (!getDataFolder().exists()) getDataFolder().mkdirs();
                y.save(linksFile);
            } catch (IOException e) {
                getLogger().warning("liens.yml non enregistré : " + e.getMessage());
            }
        });
    }

    /* ---------- l'envoi : positions des joueurs liés (fil principal), puis la requête (hors du fil principal) ---------- */

    private void tick() {
        String key = getConfig().getString("cle", "").trim();
        if (key.isEmpty() || !KEY.matcher(key).matches()) return;
        if (!sending.compareAndSet(false, true)) return;        // l'envoi précédent n'est pas fini
        JsonObject body = new JsonObject();
        JsonArray players = new JsonArray();
        for (Player p : Bukkit.getOnlinePlayers()) {
            String d = links.get(p.getUniqueId());
            if (d == null) continue;
            Location l = p.getLocation();
            JsonObject o = new JsonObject();
            o.addProperty("d", d);
            o.addProperty("w", l.getWorld() == null ? "?" : l.getWorld().getName());
            o.addProperty("x", Math.round(l.getX() * 10) / 10.0);
            o.addProperty("y", Math.round(l.getY() * 10) / 10.0);
            o.addProperty("z", Math.round(l.getZ() * 10) / 10.0);
            players.add(o);
        }
        body.add("players", players);
        if (!pendingCodes.isEmpty()) {
            JsonArray redeem = new JsonArray();
            for (Map.Entry<String, UUID> e : pendingCodes.entrySet()) {
                JsonObject o = new JsonObject();
                o.addProperty("code", e.getKey());
                o.addProperty("player", e.getValue().toString());
                redeem.add(o);
            }
            pendingCodes.clear();
            body.add("redeem", redeem);
        }
        boolean geyser = Bukkit.getPluginManager().getPlugin("Geyser-Spigot") != null || Bukkit.getPluginManager().getPlugin("floodgate") != null;
        body.addProperty("platform", (Bukkit.getName() + (geyser ? "+geyser" : "")).toLowerCase());
        String url = getConfig().getString("adresse", "https://wakey-bot.fr/api/mc/sync");
        HttpRequest req;
        try {
            req = HttpRequest.newBuilder(URI.create(url)).timeout(Duration.ofSeconds(10))
                    .header("Content-Type", "application/json").header("Authorization", "Bearer " + key)
                    .header("User-Agent", "WakeyProximite/" + getDescription().getVersion())
                    .POST(HttpRequest.BodyPublishers.ofString(gson.toJson(body))).build();
        } catch (IllegalArgumentException e) {
            sending.set(false);
            return;
        }
        http.sendAsync(req, HttpResponse.BodyHandlers.ofString()).whenComplete((res, err) -> {
            sending.set(false);
            if (err != null) { fail("Wakey injoignable (" + err.getClass().getSimpleName() + ")"); return; }
            if (res.statusCode() == 429) return;
            JsonObject o;
            try {
                JsonElement el = JsonParser.parseString(res.body());
                o = el.isJsonObject() ? el.getAsJsonObject() : new JsonObject();
            } catch (RuntimeException e) { fail("réponse illisible (HTTP " + res.statusCode() + ")"); return; }
            if (res.statusCode() != 200) {
                fail(o.has("error") ? o.get("error").getAsString() : "HTTP " + res.statusCode());
                return;
            }
            lastOk = System.currentTimeMillis();
            lastError = null;
            warned = false;
            Bukkit.getScheduler().runTask(this, () -> handle(o));
        });
    }

    private void fail(String why) {
        lastError = why;
        if (!warned) {
            warned = true;
            getLogger().warning("Chat de proximité : " + why);
        }
    }

    /* ---------- la réponse de Wakey (fil principal) ---------- */

    private void handle(JsonObject o) {
        if (o.has("radius")) radius = o.get("radius").getAsInt();
        lobby = o.has("lobby") && !o.get("lobby").isJsonNull() ? o.get("lobby").getAsString() : null;
        boolean changed = false;
        if (o.has("linked")) {
            for (JsonElement e : o.getAsJsonArray("linked")) {
                JsonObject l = e.getAsJsonObject();
                UUID u;
                try { u = UUID.fromString(l.get("player").getAsString()); } catch (RuntimeException ex) { continue; }
                Player p = Bukkit.getPlayer(u);
                if (l.has("discord")) {
                    links.put(u, l.get("discord").getAsString());
                    changed = true;
                    if (p != null) p.sendMessage(P + ChatColor.GREEN + "Compte lié à " + l.get("name").getAsString() + " sur Discord. "
                            + ChatColor.GRAY + "Rejoins le salon vocal " + (lobby != null ? "« " + lobby + " »" : "de proximité") + " : tu entendras les joueurs à moins de " + radius + " blocs.");
                } else if (p != null && l.has("error")) {
                    p.sendMessage(P + ChatColor.RED + l.get("error").getAsString());
                }
            }
        }
        if (o.has("unlink")) {
            for (JsonElement e : o.getAsJsonArray("unlink")) {
                String d = e.getAsString();
                List<UUID> gone = new ArrayList<>();
                links.forEach((u, id) -> { if (id.equals(d)) gone.add(u); });
                for (UUID u : gone) {
                    links.remove(u);
                    changed = true;
                    Player p = Bukkit.getPlayer(u);
                    if (p != null) p.sendMessage(P + "Ton compte Discord a été délié.");
                }
            }
        }
        if (changed) saveLinksLater();
        if (o.has("near") && getConfig().getBoolean("barre-action", true)) {
            JsonObject n = o.getAsJsonObject("near");
            for (Player p : Bukkit.getOnlinePlayers()) {
                String d = links.get(p.getUniqueId());
                if (d == null || !n.has(d)) { near.remove(p.getUniqueId()); continue; }
                int c = n.get(d).getAsInt();
                Integer before = near.put(p.getUniqueId(), c);
                if (before == null || before != c) {
                    String txt = c == 0 ? "🔇 Personne à portée de voix" : "🔊 Tu entends " + c + " joueur" + (c > 1 ? "s" : "");
                    p.spigot().sendMessage(ChatMessageType.ACTION_BAR, new TextComponent(ChatColor.AQUA + txt));
                }
            }
        }
    }

    /* ---------- la commande /wakey ---------- */

    @Override
    public boolean onCommand(CommandSender s, Command cmd, String label, String[] a) {
        String sub = a.length == 0 ? "aide" : a[0].toLowerCase();
        switch (sub) {
            case "lier": {
                if (!(s instanceof Player)) { s.sendMessage("Commande pour les joueurs."); return true; }
                Player p = (Player) s;
                if (!p.hasPermission("wakey.utiliser")) { p.sendMessage(P + ChatColor.RED + "Tu n'as pas la permission."); return true; }
                if (a.length < 2 || !CODE.matcher(a[1]).matches()) {
                    p.sendMessage(P + "Sur Discord, tape " + ChatColor.YELLOW + "/minecraft lier" + ChatColor.RESET + " : Wakey te donne un code de 6 caractères. Puis ici : " + ChatColor.YELLOW + "/wakey lier CODE");
                    return true;
                }
                if (getConfig().getString("cle", "").isEmpty()) { p.sendMessage(P + ChatColor.RED + "Le serveur n'est pas encore relié à Wakey (clé manquante)."); return true; }
                pendingCodes.put(a[1].toUpperCase(), p.getUniqueId());
                p.sendMessage(P + "Vérification du code…");
                return true;
            }
            case "delier": case "délier": {
                if (!(s instanceof Player)) { s.sendMessage("Commande pour les joueurs."); return true; }
                Player p = (Player) s;
                if (links.remove(p.getUniqueId()) != null) { saveLinksLater(); p.sendMessage(P + "Ton compte Discord est délié de ce serveur."); }
                else p.sendMessage(P + "Ton compte n'est lié à aucun compte Discord.");
                return true;
            }
            case "statut": {
                boolean ok = System.currentTimeMillis() - lastOk < 15000;
                s.sendMessage(P + (ok ? ChatColor.GREEN + "Relié à Wakey." : ChatColor.RED + "Pas relié à Wakey" + (lastError != null ? " : " + lastError : (getConfig().getString("cle", "").isEmpty() ? " (clé manquante)." : "."))));
                if (ok) s.sendMessage(P + "Distance de la voix : " + radius + " blocs" + (lobby != null ? ", salon vocal « " + lobby + " »" : "") + ".");
                if (s instanceof Player) {
                    Player p = (Player) s;
                    s.sendMessage(P + (links.containsKey(p.getUniqueId()) ? "Ton compte est lié à Discord." : "Ton compte n'est pas lié : /minecraft lier sur Discord, puis /wakey lier CODE ici."));
                } else s.sendMessage(P + links.size() + " joueur(s) lié(s) sur ce serveur.");
                return true;
            }
            case "cle": case "clé": {
                if (!(s instanceof ConsoleCommandSender) && !s.hasPermission("wakey.admin")) { s.sendMessage(P + ChatColor.RED + "Réservé aux administrateurs."); return true; }
                if (a.length < 2 || !KEY.matcher(a[1]).matches()) {
                    s.sendMessage(P + "Colle la clé du tableau de bord Wakey (onglet Minecraft) : /wakey cle wk_…");
                    return true;
                }
                getConfig().set("cle", a[1]);
                saveConfig();
                warned = false;
                lastError = null;
                s.sendMessage(P + ChatColor.GREEN + "Clé enregistrée. Vérifie avec /wakey statut dans quelques secondes.");
                return true;
            }
            case "recharger": {
                if (!(s instanceof ConsoleCommandSender) && !s.hasPermission("wakey.admin")) { s.sendMessage(P + ChatColor.RED + "Réservé aux administrateurs."); return true; }
                reloadConfig();
                loadLinks();
                start();
                warned = false;
                s.sendMessage(P + "Configuration rechargée.");
                return true;
            }
            default:
                s.sendMessage(P + "Chat de proximité Discord :");
                s.sendMessage(ChatColor.YELLOW + "/wakey lier CODE" + ChatColor.GRAY + " : lier ton compte (code donné par /minecraft lier sur Discord)");
                s.sendMessage(ChatColor.YELLOW + "/wakey delier" + ChatColor.GRAY + " : délier ton compte");
                s.sendMessage(ChatColor.YELLOW + "/wakey statut" + ChatColor.GRAY + " : le serveur est-il relié à Wakey ?");
                if (s.hasPermission("wakey.admin")) s.sendMessage(ChatColor.YELLOW + "/wakey cle CLÉ" + ChatColor.GRAY + ", " + ChatColor.YELLOW + "/wakey recharger" + ChatColor.GRAY + " : administrateurs");
                return true;
        }
    }

    @Override
    public List<String> onTabComplete(CommandSender s, Command cmd, String label, String[] a) {
        List<String> out = new ArrayList<>();
        if (a.length == 1) {
            for (String x : new String[]{"lier", "delier", "statut", "cle", "recharger"}) {
                if ((x.equals("cle") || x.equals("recharger")) && !s.hasPermission("wakey.admin")) continue;
                if (x.startsWith(a[0].toLowerCase())) out.add(x);
            }
        }
        return out;
    }
}

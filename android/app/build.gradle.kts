plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("io.github.takahirom.roborazzi")
}

// Signature pour le Play Store : fournie par la CI (secrets GitHub), jamais dans le dépôt
val ksFile = System.getenv("WAKEY_KEYSTORE")?.let { file(it) }

android {
    namespace = "fr.wakeybot.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "fr.wakeybot.app"
        minSdk = 26
        targetSdk = 36
        versionCode = (System.getenv("WAKEY_VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("WAKEY_VERSION_NAME") ?: "1.0"
    }

    signingConfigs {
        if (ksFile != null && ksFile.exists()) {
            create("release") {
                storeFile = ksFile
                storePassword = System.getenv("WAKEY_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("WAKEY_KEY_ALIAS")
                keyPassword = System.getenv("WAKEY_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfigs.findByName("release")?.let { signingConfig = it }
        }
    }

    // le contenu (cours, QCM, guides) généré par scripts/build-app-data.js : embarqué pour marcher hors ligne
    sourceSets["main"].assets.srcDirs("../../site/app")

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlin { jvmToolchain(17) }
    buildFeatures { compose = true }
    testOptions { unitTests.isIncludeAndroidResources = true; unitTests.all { it.testLogging { events("passed", "failed"); showStandardStreams = true } } }
    packaging { resources.excludes += "/META-INF/{AL2.0,LGPL2.1}" }
}

dependencies {
    val bom = platform("androidx.compose:compose-bom:2025.06.01")
    implementation(bom)
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("io.coil-kt.coil3:coil-compose:3.2.0")
    implementation("io.coil-kt.coil3:coil-svg:3.2.0")
    implementation("io.coil-kt.coil3:coil-network-okhttp:3.2.0")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
    // captures d'écran sans téléphone (Robolectric + Roborazzi) : vérifiées par la CI
    testImplementation("org.robolectric:robolectric:4.15.1")
    testImplementation("io.github.takahirom.roborazzi:roborazzi:1.43.0")
    testImplementation("io.github.takahirom.roborazzi:roborazzi-compose:1.43.0")
    testImplementation("androidx.compose.ui:ui-test-junit4")
    testImplementation("androidx.test.ext:junit:1.2.1")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}

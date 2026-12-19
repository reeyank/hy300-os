import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Release signing lives OUTSIDE the repo. First hit wins:
//   -Phy300Signing=<file> · $HY300_SIGNING · $HY300_SIGN_DIR/keystore.properties · android/keystore.properties (gitignored) · ~/.config/hy300-os/signing/keystore.properties
// Keys: storeFile (absolute, or relative to the properties file), storePassword, keyAlias, keyPassword.
// Without one, release falls back to the debug key with a warning (fine for local testing, not for updates in place).
val signingProps: File? = listOfNotNull(
    findProperty("hy300Signing") as String?,
    System.getenv("HY300_SIGNING"),
    System.getenv("HY300_SIGN_DIR")?.let { "$it/keystore.properties" },
    rootDir.resolve("keystore.properties").absolutePath,
    "${System.getProperty("user.home")}/.config/hy300-os/signing/keystore.properties",
).map { file(it) }.firstOrNull { it.isFile }

// Built web app to bundle. Default: <repo>/dist. scripts/android-build.sh passes -PwebDist=<private build dir>.
val webDist: String = (findProperty("webDist") as String?) ?: rootDir.resolve("../dist").absolutePath

android {
    namespace = "app.hy300.os"
    compileSdk = 34
    buildToolsVersion = "34.0.0"

    defaultConfig {
        applicationId = "app.hy300.os"
        minSdk = 26
        targetSdk = 34
        versionCode = (findProperty("versionCode") as String?)?.toInt() ?: 10
        versionName = (findProperty("versionName") as String?) ?: "0.6.0"
    }

    signingConfigs {
        if (signingProps != null) {
            create("release") {
                val p = Properties().apply { signingProps.inputStream().use { load(it) } }
                val raw = File(p.getProperty("storeFile"))
                val store = if (raw.isAbsolute) raw else signingProps.parentFile.resolve(raw.path)
                storeFile = store
                storePassword = p.getProperty("storePassword")
                keyAlias = p.getProperty("keyAlias")
                keyPassword = p.getProperty("keyPassword") ?: p.getProperty("storePassword")
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = if (signingProps != null) signingConfigs.getByName("release") else {
                logger.warn("HY300 OS: no keystore.properties found, signing release with the DEBUG key")
                signingConfigs.getByName("debug")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        buildConfig = true
    }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/web"))
    packaging {
        resources.excludes += setOf("META-INF/*.version", "kotlin/**", "DebugProbesKt.bin")
    }
}

val syncWeb by tasks.registering(Sync::class) {
    description = "Copies the built Vite app into assets/www"
    from(webDist)
    into(layout.buildDirectory.dir("generated/web/www"))
    doFirst {
        require(file("$webDist/index.html").exists()) { "No web build at $webDist — run npm run build (or scripts/android-build.sh) first." }
    }
}
tasks.named("preBuild") { dependsOn(syncWeb) }

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// CI passes the build number (-PversionCode=N); a local build is 1. The updater compares this number with the one in the release's APK name.
val code = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1
val site = (project.findProperty("siteUrl") as String?) ?: "https://mediabuyer.zakiai.io"
val repo = (project.findProperty("updateRepo") as String?) ?: "iahmed30004000-wq/zaki-mediabuyer"
// The names of the ONE fixed release the updater reads (android/update.json: the same file the release workflow reads, so the two cannot drift apart).
@Suppress("UNCHECKED_CAST")
val update = groovy.json.JsonSlurper().parse(file("../update.json")) as Map<String, String>

android {
    namespace = "app.zaki.task"
    compileSdk = 35

    defaultConfig {
        applicationId = "app.zaki.task"
        minSdk = 26
        targetSdk = 35
        versionCode = code
        versionName = "0.1.$code"
        buildConfigField("String", "SITE_URL", "\"$site\"")
        buildConfigField("String", "UPDATE_REPO", "\"$repo\"")
        buildConfigField("String", "UPDATE_TAG", "\"${update["tag"]}\"")
        buildConfigField("String", "UPDATE_APK", "\"${update["apk"]}\"")
        buildConfigField("String", "UPDATE_INFO", "\"${update["info"]}\"")
    }

    // The signing key comes from the build's environment (GitHub secrets). Without it the build is signed with the debug key: fine to try, but an update over it needs the same key.
    // an empty value (the workflow passes one when there is no key) is «no key», never a path
    val keystore = System.getenv("ANDROID_KEYSTORE_FILE")?.takeIf { it.isNotBlank() }
    // a path that was given but is not a file is a mistake, never a quiet fall back to the debug key
    if (keystore != null) require(file(keystore).exists()) { "ANDROID_KEYSTORE_FILE points to a file that does not exist" }
    signingConfigs {
        if (keystore != null) {
            create("release") {
                storeFile = file(keystore)
                storePassword = System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("ANDROID_KEY_ALIAS")
                keyPassword = System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.findByName("release") ?: signingConfigs.getByName("debug")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
}

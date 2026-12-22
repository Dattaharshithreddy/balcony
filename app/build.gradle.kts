plugins { id("com.android.application"); id("org.jetbrains.kotlin.android") }
android {
    namespace = "com.harshith.balcony"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.harshith.balcony"
        minSdk = 26
        targetSdk = 35
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.0." + (System.getenv("GITHUB_RUN_NUMBER") ?: "0")
    }
    signingConfigs {
        // Sideload key, kept in the repo so new builds install over old ones. Use a private key for the Play Store.
        create("sideload") { storeFile = file("sideload.jks"); storePassword = "balcony"; keyAlias = "balcony"; keyPassword = "balcony" }
    }
    buildTypes {
        release { signingConfig = signingConfigs["sideload"]; isMinifyEnabled = false }
        debug { signingConfig = signingConfigs["sideload"] }
    }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    lint { abortOnError = false; checkReleaseBuilds = false }
}
dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("androidx.webkit:webkit:1.12.1")
}

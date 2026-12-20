import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.compose)
}

val externalKeystorePropsFile = file("${System.getProperty("user.home")}/.opticrowd-signing/keystore.properties")
val keystorePropsFile = rootProject.file("keystore.properties").takeIf { it.exists() }
    ?: externalKeystorePropsFile
val keystoreProps = Properties().apply {
    if (keystorePropsFile.exists()) {
        keystorePropsFile.inputStream().use { load(it) }
    }
}
val releaseStoreFile = keystoreProps.getProperty("storeFile")
    ?: System.getenv("OPTICROWD_KEYSTORE_PATH")
val releaseStorePassword = keystoreProps.getProperty("storePassword")
    ?: System.getenv("OPTICROWD_KEYSTORE_PASSWORD")
val releaseKeyAlias = keystoreProps.getProperty("keyAlias")
    ?: System.getenv("OPTICROWD_KEY_ALIAS")
val releaseKeyPassword = keystoreProps.getProperty("keyPassword")
    ?: System.getenv("OPTICROWD_KEY_PASSWORD")
val hasReleaseSigning = !releaseStoreFile.isNullOrBlank() &&
    !releaseStorePassword.isNullOrBlank() &&
    !releaseKeyAlias.isNullOrBlank() &&
    !releaseKeyPassword.isNullOrBlank() &&
    file(releaseStoreFile).exists()

android {
    namespace = "com.opticrowd.mobile"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.opticrowd.mobile"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "1.1.0"
        manifestPlaceholders["appLabel"] = "OptiCrowd"
        buildConfigField("boolean", "SCANNER_ONLY", "false")
        buildConfigField("boolean", "ORGANIZER_APP", "false")

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    }

    flavorDimensions += "mode"
    productFlavors {
        create("attendee") {
            dimension = "mode"
            applicationId = "com.opticrowd.mobile"
            manifestPlaceholders["appLabel"] = "OptiCrowd"
            buildConfigField("boolean", "SCANNER_ONLY", "false")
            buildConfigField("boolean", "ORGANIZER_APP", "false")
        }
        create("organizer") {
            dimension = "mode"
            applicationId = "com.opticrowd.organizer"
            manifestPlaceholders["appLabel"] = "OptiCrowd Organizer"
            buildConfigField("boolean", "SCANNER_ONLY", "false")
            buildConfigField("boolean", "ORGANIZER_APP", "true")
        }
        create("scanner") {
            dimension = "mode"
            applicationId = "com.opticrowd.scanner"
            manifestPlaceholders["appLabel"] = "OptiCrowd Scanner"
            buildConfigField("boolean", "SCANNER_ONLY", "true")
            buildConfigField("boolean", "ORGANIZER_APP", "false")
        }
    }

    if (hasReleaseSigning) {
        signingConfigs {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        compose = true
        buildConfig = true
    }

    testOptions {
        unitTests {
            isIncludeAndroidResources = false
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material.icons.extended)
    implementation(libs.androidx.compose.foundation)

    implementation(libs.kotlinx.coroutines.android)

    // Native ARCore (optional — graceful fallback when unsupported or permission denied)
    implementation(libs.google.ar.core)

    // CameraX + ML Kit Barcode (QR join + Authorized Organizer ArUco Scanner mode)
    implementation(libs.androidx.camera.core)
    implementation(libs.androidx.camera.camera2)
    implementation(libs.androidx.camera.lifecycle)
    implementation(libs.androidx.camera.view)
    implementation(libs.google.mlkit.barcode)

    // Local deterministic QR bitmap rendering
    implementation(libs.google.zxing.core)

    implementation(libs.okhttp)

    testImplementation(libs.junit)
    testImplementation(libs.org.json)
    testImplementation(libs.kotlinx.coroutines.test)

    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    debugImplementation(libs.androidx.compose.ui.tooling)
}

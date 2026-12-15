plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val appUrl = (project.findProperty("NUTRICLOUD_URL") as String?) ?: "https://nutricloud-alpha.vercel.app"

android {
    namespace = "com.bidhan.nutricloud"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.bidhan.nutricloud"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "2.4.0"
        buildConfigField("String", "APP_URL", "\"$appUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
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
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
    implementation("androidx.activity:activity-ktx:1.9.3")
}

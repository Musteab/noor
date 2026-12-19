plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Override with: gradlew assembleDebug -Pnoor.baseUrl=http://192.168.x.x:8000
val baseUrl = (findProperty("noor.baseUrl") as String? ?: "https://dojop9o5y6m1a.cloudfront.net").trimEnd('/')

android {
    namespace = "com.noor.watch"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.noor.watch"
        minSdk = 34
        targetSdk = 34
        versionCode = 1
        versionName = "0.1"
        buildConfigField("String", "BASE_URL", "\"$baseUrl\"")
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { jvmToolchain(17) }

dependencies {
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.wear.compose:compose-material3:1.5.6")
    implementation("androidx.wear.compose:compose-foundation:1.5.6")
    implementation("androidx.wear:wear-input:1.1.0")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}

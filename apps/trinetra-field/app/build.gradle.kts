import java.util.Properties

plugins {
  id("com.android.application")
  id("org.jetbrains.kotlin.android")
  id("org.jetbrains.kotlin.plugin.compose")
  id("org.jetbrains.kotlin.plugin.serialization")
  id("com.google.dagger.hilt.android") version "2.48" apply true
  id("org.jetbrains.kotlin.kapt")
}

val rootEnv = Properties().apply {
  val f = rootProject.file("../../.env.local")
  if (f.exists()) f.inputStream().use { load(it) }
}
val supabaseUrl = (rootEnv.getProperty("VITE_SUPABASE_URL") ?: "").trim().removeSurrounding("\"")
val supabaseAnonKey = (rootEnv.getProperty("VITE_SUPABASE_ANON_KEY") ?: "").trim().removeSurrounding("\"")

android {
  namespace = "in.gov.ap.trinetra.field"
  compileSdk = 35

  defaultConfig {
    applicationId = "in.gov.ap.trinetra.field"
    minSdk = 26
    targetSdk = 35
    versionCode = 1
    versionName = "1.0.0"

    buildConfigField("String", "SUPABASE_URL", "\"$supabaseUrl\"")
    buildConfigField("String", "SUPABASE_ANON_KEY", "\"$supabaseAnonKey\"")
  }

  flavorDimensions += "role"
  productFlavors {
    create("gateway") {
      dimension = "role"
      applicationIdSuffix = ".gateway"
      resValue("string", "app_name", "TRINETRA Gateway")
      buildConfigField("boolean", "IS_GATEWAY_BUILD", "true")
    }
    create("police") {
      dimension = "role"
      applicationIdSuffix = ".police"
      resValue("string", "app_name", "TRINETRA Police")
      buildConfigField("boolean", "IS_GATEWAY_BUILD", "false")
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = false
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
    compose = true
    buildConfig = true
  }
}

dependencies {
  val composeBom = platform("androidx.compose:compose-bom:2024.11.00")
  implementation(composeBom)
  implementation("androidx.core:core-ktx:1.15.0")
  implementation("androidx.activity:activity-compose:1.9.3")
  implementation("androidx.compose.ui:ui")
  implementation("androidx.compose.material3:material3")
  implementation("androidx.compose.ui:ui-tooling-preview")
  implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
  implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
  implementation("com.google.dagger:hilt-android:2.48")
  kapt("com.google.dagger:hilt-android-compiler:2.48")

  // Testing dependencies
  testImplementation("junit:junit:4.13.2")
  testImplementation("org.mockito:mockito-core:5.11.0")
  testImplementation("org.mockito.kotlin:mockito-kotlin:5.1.0")
  testImplementation("org.robolectric:robolectric:4.11")
  testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.8.0")
  testImplementation("androidx.arch.core:core-testing:2.2.0")
  testImplementation("androidx.test.ext:junit:1.1.5")
  testImplementation("androidx.test:rules:1.5.0")

  // Android instrumented tests
  androidTestImplementation("androidx.test.ext:junit:1.1.5")
  androidTestImplementation("androidx.test.espresso:espresso-core:3.5.1")
  androidTestImplementation("androidx.compose.ui:ui-test-junit4:1.6.1")
  androidTestImplementation("androidx.compose.ui:ui-test-manifest:1.6.1")
  androidTestImplementation("com.google.dagger:hilt-android-testing:2.48")
  kaptAndroidTest("com.google.dagger:hilt-android-compiler:2.48")
}

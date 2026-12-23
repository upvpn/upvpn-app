import com.android.build.gradle.internal.cxx.configure.gradleLocalProperties
import java.io.FileInputStream
import java.util.Properties
import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.serialization") version "2.5.0"
    id("com.google.devtools.ksp") version "2.3.6"
    id("kotlin-parcelize")
    id("org.jetbrains.kotlin.plugin.compose") version "2.5.0"
}

val keystorePropertiesFile: File = rootProject.file("keystore.properties")
val keystoreProperties = Properties()

if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

android {
    namespace = "app.upvpn.upvpn"
    compileSdk {
        version = release(37) { minorApiLevel = 2 }
    }

    ndkVersion = "29.0.14206865"

    defaultConfig {
        applicationId = "app.upvpn.upvpn"
        minSdk = 24
        targetSdk = 37
        versionCode = 24
        versionName = "u14"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    externalNativeBuild {
        cmake {
            path("tunnel/CMakeLists.txt")
        }
    }

    if (keystorePropertiesFile.exists()) {
        signingConfigs {
            create("release") {
                storeFile =
                    file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {

        all {
            externalNativeBuild {
                cmake {
                    targets("libwg-go.so")
                    arguments("-DGRADLE_USER_HOME=${project.gradle.gradleUserHomeDir}")
                    arguments("-DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON")
                }
            }
        }

        debug {
            isMinifyEnabled = false
            versionNameSuffix = ".debug"
            val baseUrl = gradleLocalProperties(rootDir, providers).getProperty(
                "baseUrl",
                "\"https://upvpn.app\""
            )
            buildConfigField(
                "String",
                "UPVPN_BASE_URL",
                baseUrl
            )
            val googleClientId = gradleLocalProperties(rootDir, providers).getProperty(
                "googleClientId",
                "\"\""
            )
            buildConfigField(
                "String",
                "GOOGLE_CLIENT_ID",
                googleClientId
            )

            externalNativeBuild {
                cmake {
                    arguments("-DANDROID_PACKAGE_NAME=${namespace}")
                }
            }
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            buildConfigField("String", "UPVPN_BASE_URL", "\"https://upvpn.app\"")
            buildConfigField("String", "GOOGLE_CLIENT_ID", "\"829217973088-5a9m1s8t3c1pqdl5mq5qab6770m7ogqm.apps.googleusercontent.com\"")

            signingConfig = signingConfigs.getByName("release")

            externalNativeBuild {
                cmake {
                    arguments("-DANDROID_PACKAGE_NAME=${namespace}")
                }
            }
        }
    }

    flavorDimensions += listOf("upvpn")

    productFlavors {
        create("production") {
            dimension = "upvpn"
            isDefault = true
            buildConfigField("Boolean", "IS_AMAZON", "false")
        }

        create("amazon") {
            dimension = "upvpn"
            buildConfigField("Boolean", "IS_AMAZON", "true")
            versionNameSuffix = ".amzn"
        }
    }

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlin {
        compilerOptions {
            jvmTarget = JvmTarget.fromTarget("17")
        }
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    val navVersion = "2.10.2"
    val roomVersion = "2.8.5"
    val sandwichVersion = "2.4.0"
    val billingVersion = "9.2.1"

    implementation("androidx.core:core-ktx:1.20.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.11.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.11.1")
    implementation("androidx.activity:activity-compose:1.13.1")
    implementation(platform("androidx.compose:compose-bom:2026.12.00"))
    implementation("androidx.compose.ui:ui:1.13.1")
    implementation("androidx.compose.ui:ui-graphics:1.13.1")
    implementation("androidx.compose.ui:ui-tooling-preview:1.13.1")
    implementation("androidx.compose.material3:material3:1.5.0")
    implementation("androidx.compose.material3:material3-window-size-class:1.5.0")
    implementation("androidx.compose.material:material-icons-extended:1.7.8")
    implementation("androidx.navigation:navigation-compose:$navVersion")
    implementation("com.google.accompanist:accompanist-adaptive:0.37.3")

    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.13.0")

    implementation("com.squareup.retrofit2:retrofit:3.0.0")
    implementation("com.jakewharton.retrofit:retrofit2-kotlinx-serialization-converter:1.0.0")
    implementation("com.squareup.okhttp3:okhttp:5.5.1")

    implementation("com.michael-bull.kotlin-result:kotlin-result:2.3.1")

    implementation("androidx.room:room-runtime:$roomVersion")

    // Kotlin Symbol Processing (KSP) for Room
    ksp("androidx.room:room-compiler:$roomVersion")

    // Network response
    implementation("com.github.skydoves:sandwich-retrofit:$sandwichVersion")

    // IAP
    implementation("com.android.billingclient:billing:$billingVersion")
    implementation("com.android.billingclient:billing-ktx:$billingVersion")

    // In-App Review (production flavor only)
    "productionImplementation"("com.google.android.play:review:2.0.2")
    "productionImplementation"("com.google.android.play:review-ktx:2.0.2")

    // Credential Manager for Google Sign-In (production flavor only)
    "productionImplementation"("androidx.credentials:credentials:1.6.0-rc02")
    "productionImplementation"("androidx.credentials:credentials-play-services-auth:1.6.0-rc02")
    "productionImplementation"("com.google.android.libraries.identity.googleid:googleid:1.1.1")


    // for java.time
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.5")

    compileOnly("com.google.code.findbugs:jsr305:3.0.2")

    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.7.0")
    androidTestImplementation(platform("androidx.compose:compose-bom:2026.12.00"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    implementation("androidx.compose.ui:ui-tooling")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}

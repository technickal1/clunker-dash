plugins { id("com.android.application") }

android {
    namespace = "app.rusttorocket.tv"
    compileSdk = 36
    defaultConfig {
        applicationId = "app.rusttorocket.tv" // the first name; kept so the installed app (and its save) updates in place
        minSdk = 26
        targetSdk = 36
        versionCode = 2
        versionName = "0.2.0"
    }
}

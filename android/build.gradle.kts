// Plugins are declared here (not applied) so every module and the convention
// plugins in build-logic share one classpath and one version of each plugin.
// Declaring the Kotlin plugin also lifts AGP's built-in Kotlin to 2.5.0.
plugins {
    alias(libs.plugins.android.application) apply false
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.kotlin.serialization) apply false
    alias(libs.plugins.ksp) apply false
    alias(libs.plugins.hilt) apply false
}

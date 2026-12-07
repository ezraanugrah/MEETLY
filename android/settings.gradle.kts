pluginManagement {
    includeBuild("build-logic")
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google {
            content {
                includeGroupByRegex("com\\.android.*")
                includeGroupByRegex("com\\.google.*")
                includeGroupByRegex("androidx.*")
            }
        }
        mavenCentral()
        // LiveKit's Android SDK needs `audioswitch`, which is published only on JitPack (ADR 033):
        // that one group comes from JitPack, and nothing else may.
        exclusiveContent {
            forRepository { maven("https://jitpack.io") { name = "JitPack" } }
            filter { includeGroup("com.github.davidliu") }
        }
    }
}

rootProject.name = "Meetly"
enableFeaturePreview("TYPESAFE_PROJECT_ACCESSORS")

include(":app")
include(":core:model")
include(":core:designsystem")
include(":core:domain")
include(":core:data")
include(":core:network")
include(":core:datastore")
include(":core:ui")
include(":core:rtc")
include(":core:testing")
include(":feature:onboarding")
include(":feature:auth")
include(":feature:home")
include(":feature:settings")
include(":feature:meeting")

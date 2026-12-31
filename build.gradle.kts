import org.gradle.jvm.toolchain.JavaLanguageVersion
import org.jetbrains.intellij.platform.gradle.IntelliJPlatformType

plugins {
    id("java")
    id("org.jetbrains.kotlin.jvm") version "2.4.10"
    id("org.jetbrains.intellij.platform") version "2.20.1"
}

group = "de.aarondietz"
version = "1.0.0"

// E2E Ollama backend selection: only the explicit Gradle property selects real mode. Absent or
// blank means the deterministic mock; unknown values fail configuration instead of auto-detecting.
val e2eOllamaMode = providers.gradleProperty("e2eOllama").orElse("mock").get().trim().lowercase()
if (e2eOllamaMode != "mock" && e2eOllamaMode != "real") {
    throw org.gradle.api.GradleException(
        "Invalid -Pe2eOllama='$e2eOllamaMode'; expected 'mock' or 'real'.",
    )
}
val e2eOllamaReal = e2eOllamaMode == "real"
val mockOnlyE2eClasses = listOf(
    "de.aarondietz.localizepipe.e2e.MockOllamaServerTest",
    "de.aarondietz.localizepipe.e2e.OnboardingNegativePathsMockE2ETest",
    "de.aarondietz.localizepipe.e2e.SettingsFailureAndPersistenceMockE2ETest",
    "de.aarondietz.localizepipe.e2e.ToolWindowActionsFailureAndCancelMockE2ETest",
    "de.aarondietz.localizepipe.e2e.EmptyProjectLifecycleMockE2ETest",
    "de.aarondietz.localizepipe.e2e.RichProjectLocaleMockE2ETest",
    "de.aarondietz.localizepipe.e2e.IdeFailureReportingProofTest",
    "de.aarondietz.localizepipe.e2e.OllamaProcessManagementMockE2ETest",
)

repositories {
    mavenCentral()
    intellijPlatform {
        defaultRepositories()
    }
}

// Read more: https://plugins.jetbrains.com/docs/intellij/tools-intellij-platform-gradle-plugin.html
dependencies {
    intellijPlatform {
        intellijIdea("2026.1") // Check at https://www.jetbrains.com/idea/download/other/ what is the newest version
        testFramework(org.jetbrains.intellij.platform.gradle.TestFrameworkType.Platform)

        // Add plugin dependencies for compilation here:
    }

    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.11.0")
    testImplementation("junit:junit:4.13.2")
}

intellijPlatform {
    pluginConfiguration {
        ideaVersion {
            sinceBuild = "253"
        }

        changeNotes = """
            - Local-only Ollama workflow: Hugging Face provider removed; TranslateGemma 4B deprecated and removed from defaults/selectors; optional local Ollama process management with opt-in auto-start, stop-owned Ollama on IDE exit and explicit Start/Stop.
            - Measured per-language model routing with Small hybrid as the default, quality evidence, and safe below-bar/unmeasured defaults.
            - Nine-page guided setup wizard, redesigned Settings, model download/removal and real translation verification.
            - Language recommendations and explicit Append/Overwrite language steering modes.
            - Platform-aware Android/Compose locale identity with explicit journaled folder migration and conflict diagnostics.
            - Opt-in source-order XML sync, commit translation pre-flight, and Ollama model keep-alive.
        """.trimIndent().markdownToHtml()
    }

    pluginVerification {
        ides {
            create(IntelliJPlatformType.IntellijIdeaUltimate, "2025.3.2")
            create(IntelliJPlatformType.IntellijIdeaUltimate, "2026.1")
            create(IntelliJPlatformType.IntellijIdeaUltimate, "2026.2")
            create(IntelliJPlatformType.IntellijIdeaUltimate, "2026.3")
            create(IntelliJPlatformType.AndroidStudio, "2026.2.2.1")
            recommended()
        }
    }

    signing {
        providers.environmentVariable("CERTIFICATE_CHAIN_FILE").orNull?.let {
            certificateChainFile = file(it)
        }
        providers.environmentVariable("PRIVATE_KEY_FILE").orNull?.let {
            privateKeyFile = file(it)
        }
        providers.environmentVariable("PRIVATE_KEY_PASSWORD").orNull?.let {
            password = it
        }
    }

    publishing {
        providers.environmentVariable("PUBLISH_TOKEN").orNull?.let {
            token = it
        }
        channels = providers.gradleProperty("pluginChannel").orNull?.let { listOf(it) } ?: listOf("default")
    }
}

val testUiCurrent by intellijPlatformTesting.testIdeUi.registering {
    type = IntelliJPlatformType.IntellijIdea
    version = "2026.3.2"
}

// IPGP 2.20.1 wires a custom testIdeUi source set's default Starter to the base platform
// (261.22158.277) while the task itself runs against 2026.3.2. Replace that source-set Starter
// stack with the 263.9005.84 Starter and the idea-ultimate product artifact so the adapter and
// test runtime match the target IDE.
afterEvaluate {
    // IPGP's TestIdeUiTask configureEach action adds the base-platform Starter dependency
    // lazily via Configuration.withDependencies. Realize the custom task, then register a later
    // withDependencies action that drops that 261.22158.277 default so the source set compiles
    // and runs against the 2026.3.2 Starter/product artifact instead.
    tasks.named("testUiCurrent").get()
    val starterVersion = "263.9005.84"
    configurations.named("testUiCurrentImplementation").configure {
        withDependencies {
            removeIf { dependency ->
                (dependency.group == "com.jetbrains.intellij.tools" ||
                    dependency.group == "com.jetbrains.intellij.driver") &&
                    dependency.version != starterVersion
            }
        }
    }
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.tools:ide-starter-squashed:$starterVersion")
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.tools:ide-starter-junit5:$starterVersion")
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.tools:ide-starter-driver:$starterVersion")
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.tools:ide-starter-product-idea-ultimate:$starterVersion")
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.driver:driver-client:$starterVersion")
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.driver:driver-sdk:$starterVersion")
    dependencies.add("testUiCurrentImplementation", "com.jetbrains.intellij.driver:driver-model:$starterVersion")
    // Starter 263 is compiled for Java 25 (class file version 69), while IPGP launches test
    // workers on Java 21 by default. Keep the compile target at 21 and run only this target's
    // test worker on a Java 25 toolchain.
    tasks.named<Test>("testUiCurrent") {
        javaLauncher.set(javaToolchains.launcherFor {
            languageVersion.set(JavaLanguageVersion.of(25))
        })
    }
    // Starter 261 publishes JUnit 5 API and Kodein with runtime scope only; compile source sets
    // need the API artifacts explicitly. 263 already exposes JUnit 6 API and Kodein 7.33 on its
    // compile classpath, so only the 2026.1 source set needs these pins.
    dependencies.add("testUiImplementation", "org.junit.jupiter:junit-jupiter-api:5.13.4")
    dependencies.add("testUiImplementation", "org.kodein.di:kodein-di-jvm:7.26.1")
    // Starter 261 does not carry the JUnit Platform engine or launcher; Gradle's JUnit Platform
    // test executor needs both on the runtime classpath.
    dependencies.add("testUiRuntimeOnly", "org.junit.jupiter:junit-jupiter-engine:5.13.4")
    dependencies.add("testUiRuntimeOnly", "org.junit.platform:junit-platform-launcher:1.13.4")
    // IPGP's 2026.1 IDE platform dependency pins kotlin-stdlib 2.1.20. Starter 261 and classes
    // compiled by this project's Kotlin 2.4 compiler emit debug metadata v2, which that older
    // stdlib rejects with a fatal coroutine exception during Starter shutdown. Force the
    // compiler-matching stdlib on the baseline UI test classpath.
    listOf("testUiCompileClasspath", "testUiRuntimeClasspath").forEach { configurationName ->
        configurations.named(configurationName).configure {
            resolutionStrategy.force("org.jetbrains.kotlin:kotlin-stdlib:2.4.10")
        }
    }
}

val runIdeCustom by intellijPlatformTesting.runIde.registering {
    version = "2026.2"

    task {
        description = "Runs IntelliJ IDEA 2026.1 with the plugin installed."
    }
}

val runAndroidStudio by intellijPlatformTesting.runIde.registering {
    type = IntelliJPlatformType.AndroidStudio
    version = "2026.1.3.6"

    task {
        description = "Runs Android Studio 2026.1 with the plugin installed."
    }
}

tasks {
    // Set the JVM compatibility versions
    withType<JavaCompile> {
        sourceCompatibility = "21"
        targetCompatibility = "21"
    }

    withType<Test> {
        if (name == "testUi" || name == "testUiCurrent") {
            systemProperty("localizepipe.e2e.ollama.mode", e2eOllamaMode)
            // Starter unpacks the Linux IDE tar.gz through IntelliJ's MultiRoutingFsPath, which
            // accesses sun.nio.fs classes from its unnamed module. JDK 17+ strong encapsulation
            // rejects that with IllegalAccessError unless sun.nio.fs is exported to unnamed code.
            jvmArgs(
                "--add-exports=java.base/sun.nio.fs=ALL-UNNAMED",
                "--add-opens=java.base/sun.nio.fs=ALL-UNNAMED",
            )
            systemProperty("user.language", "en")
            systemProperty("user.country", "US")
            systemProperty("localizepipe.e2e.watchdog.seconds", "900")
            // Per-test hard watchdog is in BaseUiTest; JUnit timeout provides a second bound
            // for tests that fail before the Starter run begins.
            systemProperty("junit.jupiter.execution.timeout.default", "15m")
            systemProperty("junit.jupiter.execution.timeout.thread.mode.default", "SEPARATE_THREAD")
            if (e2eOllamaReal) {
                val realSuffix = "${name}RealOllama"
                // The mock contract and mock-only failure/edge scenarios are deliberately not
                // part of the real-backend target. Real runs produce four scenario testcases.
                filter {
                    mockOnlyE2eClasses.forEach { className -> excludeTestsMatching(className) }
                }
                reports.junitXml.outputLocation.set(layout.buildDirectory.dir("test-results/$realSuffix"))
                reports.html.outputLocation.set(layout.buildDirectory.dir("reports/tests/$realSuffix"))
                binaryResultsDirectory.set(layout.buildDirectory.dir("test-results/$realSuffix/binary"))
                systemProperty(
                    "ui.test.screenshots.path",
                    layout.buildDirectory.dir("reports/ui-test-screenshots/$realSuffix").get().asFile.absolutePath,
                )
                testLogging { showStandardStreams = true }
            } else {
                systemProperty(
                    "ui.test.screenshots.path",
                    layout.buildDirectory.dir("reports/ui-test-screenshots/$name").get().asFile.absolutePath,
                )
            }
        }
    }

    named("verifyPluginSignature") {
        dependsOn("signPlugin")
        notCompatibleWithConfigurationCache("Marketplace ZIP signing tasks are not reliably configuration-cache compatible.")
    }

    named("signPlugin") {
        notCompatibleWithConfigurationCache("Marketplace ZIP signing tasks are not reliably configuration-cache compatible.")
    }
}

// Generated sources (alpha Step B). Machine output only: nothing hand-written lives here.
// Regenerate with `eval/scripts/generate_routing_kotlin.js`; CI checks it with --check.
sourceSets {
    main {
        kotlin.srcDir("src/generated/kotlin")
    }
    matching { it.name == "testUi" || it.name == "testUiCurrent" }.configureEach {
        kotlin.srcDir("src/testUiShared/kotlin")
        resources.srcDir("src/testUiShared/resources")
        compileClasspath += sourceSets["main"].output
        runtimeClasspath += sourceSets["main"].output
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_21)
        jvmDefault.set(org.jetbrains.kotlin.gradle.dsl.JvmDefaultMode.NO_COMPATIBILITY)
    }
}

private fun String.markdownToHtml(): String {
    val lines = this.trimIndent().lines()
    val htmlLines = mutableListOf<String>()
    var inList = false

    for (line in lines) {
        val trimmed = line.trim()
        if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
            if (!inList) {
                htmlLines.add("<ul>")
                inList = true
            }
            val content = trimmed.substring(2).trim()
            htmlLines.add("  <li>$content</li>")
        } else {
            if (inList) {
                htmlLines.add("</ul>")
                inList = false
            }
            if (trimmed.isNotEmpty()) {
                htmlLines.add("<p>$trimmed</p>")
            }
        }
    }
    if (inList) {
        htmlLines.add("</ul>")
    }
    return htmlLines.joinToString("\n")
}

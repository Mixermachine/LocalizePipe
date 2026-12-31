package de.aarondietz.localizepipe.e2e

import java.nio.charset.StandardCharsets
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption
import java.security.MessageDigest

object UiTestFixtures {
    const val FIXTURE_RESOURCE = "/test-projects/basic-android-project"

    fun fixtureSource(): Path {
        val url = checkNotNull(UiTestFixtures::class.java.getResource(FIXTURE_RESOURCE)) {
            "Missing fixture resource $FIXTURE_RESOURCE on the test classpath"
        }
        check(url.protocol == "file") {
            "Fixture resource must be an unpacked directory in the test classpath, got $url"
        }
        return Path.of(url.toURI())
    }

    fun copyFixture(target: Path): Path {
        val source = fixtureSource()
        if (Files.exists(target)) deleteRecursively(target)
        Files.walk(source).use { stream ->
            stream.forEach { path ->
                val destination = target.resolve(source.relativize(path).toString())
                if (Files.isDirectory(path)) {
                    Files.createDirectories(destination)
                } else {
                    Files.createDirectories(destination.parent)
                    Files.copy(path, destination, StandardCopyOption.REPLACE_EXISTING)
                }
            }
        }
        return target
    }

    fun seedConfiguredProject(projectDir: Path) {
        val bindingId = sha256Hex("ANDROID_RES:res|de|values-de").take(16)
        val settings = """
            {
              "schemaVersion": 2,
              "rootScopes": {
                "ANDROID_RES:res": {
                  "kind": "ANDROID_RES",
                  "rootRelativePath": "res",
                  "languages": {
                    "de": {
                      "translationLocaleTag": "de"
                    }
                  },
                  "folderBindings": [
                    {
                      "schemaVersion": 1,
                      "id": "$bindingId",
                      "platformTag": "de",
                      "qualifier": "values-de",
                      "localeTag": "de",
                      "originOperationId": "seed"
                    }
                  ]
                }
              }
            }
        """.trimIndent() + "\n"
        Files.writeString(
            projectDir.resolve("src/main/localizepipe-settings.json"),
            settings,
            StandardCharsets.UTF_8,
        )
    }

    fun settingsFile(projectDir: Path): Path = projectDir.resolve("src/main/localizepipe-settings.json")

    fun sourceHashesFile(projectDir: Path): Path = projectDir.resolve("src/main/localizepipe-source-hashes.json")

    fun valuesFile(projectDir: Path): Path = projectDir.resolve("src/main/res/values/strings.xml")

    fun valuesDeFile(projectDir: Path): Path = projectDir.resolve("src/main/res/values-de/strings.xml")

    fun bindingId(scopeKey: String, platformTag: String, qualifier: String): String =
        sha256Hex("$scopeKey|$platformTag|$qualifier").take(16)

    fun copyDirectory(source: Path, target: Path) {
        Files.walk(source).use { stream ->
            stream.forEach { path ->
                val destination = target.resolve(source.relativize(path).toString())
                if (Files.isDirectory(path)) {
                    Files.createDirectories(destination)
                } else {
                    Files.createDirectories(destination.parent)
                    Files.copy(path, destination, StandardCopyOption.REPLACE_EXISTING)
                }
            }
        }
    }

    fun snapshotFiles(projectDir: Path, vararg relativePaths: String): Map<String, ByteArray> =
        relativePaths.associateWith { relative ->
            val path = projectDir.resolve(relative)
            if (Files.exists(path)) Files.readAllBytes(path) else ByteArray(0)
        }

    private fun sha256Hex(value: String): String =
        MessageDigest.getInstance("SHA-256")
            .digest(value.toByteArray(StandardCharsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

    private fun deleteRecursively(target: Path) {
        if (!Files.exists(target)) return
        Files.walk(target).use { stream ->
            stream.sorted(Comparator.reverseOrder()).forEach { Files.deleteIfExists(it) }
        }
    }
}

import com.github.jengelman.gradle.plugins.shadow.tasks.ShadowJar

val exposedVersion = "1.6.1"
val flywayVersion = "13.13.0"
val testcontainersVersion = "2.0.5"

plugins {
    kotlin("jvm") version "2.5.0"
    kotlin("plugin.serialization") version "2.5.0"

    id("io.ktor.plugin") version "3.6.2"
    id("org.jlleitschuh.gradle.ktlint") version "14.2.0"
    id("io.github.ben-manes.versions") version "0.67.0"
}

group = "br.com.gabryel"
version = "0.0.1"

application {
    mainClass.set("br.com.gabryel.movieclub.ApplicationKt")
    val isDevelopment: Boolean = project.ext.has("development")
    applicationDefaultJvmArgs = listOf("-Dio.ktor.development=$isDevelopment")
}

repositories {
    mavenCentral()
}

dependencies {
    // Ktor Server
    implementation("io.ktor:ktor-server-core-jvm")
    implementation("io.ktor:ktor-server-netty-jvm")
    implementation("io.ktor:ktor-server-content-negotiation-jvm")
    implementation("io.ktor:ktor-serialization-kotlinx-json-jvm")
    implementation("io.ktor:ktor-server-auth-jvm")
    implementation("io.ktor:ktor-server-auth-jwt-jvm")
    implementation("io.ktor:ktor-server-cors-jvm")
    implementation("io.ktor:ktor-server-compression-jvm")
    implementation("io.ktor:ktor-server-call-logging-jvm")
    implementation("io.ktor:ktor-server-status-pages-jvm")
    implementation("io.ktor:ktor-server-metrics-micrometer-jvm")
    implementation("io.micrometer:micrometer-registry-prometheus:1.18.0")

    // Ktor Client (TMDB API)
    implementation("io.ktor:ktor-client-core-jvm")
    implementation("io.ktor:ktor-client-cio-jvm")
    implementation("io.ktor:ktor-client-content-negotiation-jvm")

    // Exposed ORM
    implementation("org.jetbrains.exposed:exposed-core:$exposedVersion")
    implementation("org.jetbrains.exposed:exposed-dao:$exposedVersion")
    implementation("org.jetbrains.exposed:exposed-jdbc:$exposedVersion")
    implementation("org.jetbrains.exposed:exposed-kotlin-datetime:$exposedVersion")
    implementation("org.jetbrains.exposed:exposed-json:$exposedVersion")

    // Database
    implementation("org.postgresql:postgresql:42.7.15")
    implementation("com.zaxxer:HikariCP:7.1.0")
    implementation("org.flywaydb:flyway-core:$flywayVersion")
    implementation("org.flywaydb:flyway-database-postgresql:$flywayVersion")

    // JWT
    implementation("com.auth0:java-jwt:4.6.2")

    // Password hashing
    implementation("de.mkammerer:argon2-jvm:2.12")

    // AWS S3
    implementation("software.amazon.awssdk:s3:2.60.0")

    // CSV import
    implementation("org.apache.commons:commons-csv:1.14.1")

    // Logging
    implementation("ch.qos.logback:logback-classic:1.6.8")

    // Testing
    testImplementation("io.ktor:ktor-server-test-host-jvm")
    testImplementation("io.ktor:ktor-client-mock-jvm")
    testImplementation("org.jetbrains.kotlin:kotlin-test-junit")
    testImplementation("io.mockk:mockk:1.14.13")
    testImplementation("org.testcontainers:testcontainers-postgresql:$testcontainersVersion")
}

tasks.withType<ShadowJar> {
    mergeServiceFiles()
}

// Local dev only: `run` needs DATABASE_URL/TMDB_API_KEY/etc. as real environment variables (the app reads them via
// System.getenv(), never parses .env itself), which previously meant remembering to prefix every invocation with
// `set -a && source .env && set +a`. Loads the same root-level .env here instead, so a bare `./gradlew :backend:run`
// works on its own. Silently does nothing when .env is absent (Docker Compose/CI set real env vars directly, no
// file to load) rather than failing the task.
tasks.named<JavaExec>("run") {
    val envFile = rootProject.file(".env")
    if (envFile.exists()) {
        envFile.readLines()
            .map { it.trim() }
            .filter { it.isNotEmpty() && !it.startsWith("#") }
            .forEach { line ->
                val (key, value) = line.split("=", limit = 2)
                environment(key, value)
            }
    }
}

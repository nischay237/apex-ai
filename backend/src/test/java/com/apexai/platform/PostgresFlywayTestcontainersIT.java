package com.apexai.platform;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.JdbcTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import org.testcontainers.utility.DockerImageName;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies all V1-V10 Flyway migrations (including pgvector HNSW, tsvector GIN, RLS & composite indexes)
 * against a real PostgreSQL 17 + pgvector container when ENABLE_DOCKER_TESTS=true.
 */
@SpringBootTest(properties = {
    "spring.flyway.enabled=true",
    "spring.jpa.hibernate.ddl-auto=validate",
    "spring.jpa.properties.hibernate.default_schema=apex",
    "spring.datasource.hikari.schema=apex",
    "spring.autoconfigure.exclude=org.springframework.boot.kafka.autoconfigure.KafkaAutoConfiguration,org.springframework.boot.data.redis.autoconfigure.DataRedisAutoConfiguration",
    "apex.env=test",
    "apex.ai-engine-url=",
    "apex.internal-service-secret=apex-testcontainers-internal-hmac-secret-32bytes",
    "apex.jwt.signing-secret=apex-testcontainers-jwt-signing-secret-minimum-32-bytes",
    "apex.encryption.key=apex-testcontainers-aes-256-key-32b"
})
@EnabledIfEnvironmentVariable(named = "ENABLE_DOCKER_TESTS", matches = "true")
@Testcontainers(disabledWithoutDocker = true)
class PostgresFlywayTestcontainersIT {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer(
        DockerImageName.parse("pgvector/pgvector:pg17").asCompatibleSubstituteFor("postgres")
    )
        .withDatabaseName("apex_ai")
        .withUsername("apex")
        .withPassword("apex_test_pass");

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    void allCoreTablesPgvectorExtensionAndV10IndexesAreMigrated() {
        Integer tableCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'apex'",
            Integer.class
        );
        assertThat(tableCount).isGreaterThanOrEqualTo(20);

        Integer v10IdxCount = jdbcTemplate.queryForObject(
            "SELECT count(*) FROM pg_indexes WHERE schemaname = 'apex' AND indexname = 'idx_dlq_unreplayed'",
            Integer.class
        );
        assertThat(v10IdxCount).isEqualTo(1);
    }
}

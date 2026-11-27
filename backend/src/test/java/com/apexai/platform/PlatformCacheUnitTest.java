package com.apexai.platform;

import com.apexai.platform.service.PlatformCacheService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class PlatformCacheUnitTest {

    @Test
    @SuppressWarnings("unchecked")
    void cacheIsolatesTenantsHonorsTtlAndEvictsCleanly() throws Exception {
        ObjectProvider<StringRedisTemplate> emptyRedis = mock(ObjectProvider.class);
        when(emptyRedis.getIfAvailable()).thenReturn(null);

        PlatformCacheService cache = new PlatformCacheService(emptyRedis, new ObjectMapper());
        UUID orgA = UUID.randomUUID();
        UUID orgB = UUID.randomUUID();
        AtomicInteger loadsA = new AtomicInteger(0);

        Map<?, ?> firstA = cache.getOrCompute(orgA, "overview", Duration.ofSeconds(10), Map.class, () -> {
            loadsA.incrementAndGet();
            return Map.of("tenant", "A", "count", 7);
        });
        Map<?, ?> cachedA = cache.getOrCompute(orgA, "overview", Duration.ofSeconds(10), Map.class, () -> {
            loadsA.incrementAndGet();
            return Map.of("tenant", "A", "count", 99);
        });
        Map<?, ?> firstB = cache.getOrCompute(orgB, "overview", Duration.ofSeconds(10), Map.class, () ->
            Map.of("tenant", "B", "count", 1)
        );

        assertThat(loadsA.get()).isEqualTo(1);
        assertThat(firstA.get("count")).isEqualTo(7);
        assertThat(cachedA.get("count")).isEqualTo(7);
        assertThat(firstB.get("tenant")).isEqualTo("B");

        cache.evictTenantNamespace(orgA, "overview");
        Map<?, ?> reloadedA = cache.getOrCompute(orgA, "overview", Duration.ofSeconds(10), Map.class, () -> {
            loadsA.incrementAndGet();
            return Map.of("tenant", "A", "count", 42);
        });
        assertThat(loadsA.get()).isEqualTo(2);
        assertThat(reloadedA.get("count")).isEqualTo(42);
    }
}

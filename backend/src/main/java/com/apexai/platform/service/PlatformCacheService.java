package com.apexai.platform.service;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import tools.jackson.databind.ObjectMapper;

import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Phase 15: Tenant-scoped distributed cache backed by Redis 7 when available,
 * with bounded in-memory TTL fallback for local/H2 profiles and instant tenant invalidation.
 */
@Service
public class PlatformCacheService {

    private record LocalEntry(String json, Instant expiresAt) {}

    private final ObjectProvider<StringRedisTemplate> redisProvider;
    private final ObjectMapper objectMapper;
    private final ConcurrentHashMap<String, LocalEntry> localCache = new ConcurrentHashMap<>();

    public PlatformCacheService(ObjectProvider<StringRedisTemplate> redisProvider, ObjectMapper objectMapper) {
        this.redisProvider = redisProvider;
        this.objectMapper = objectMapper;
    }

    public static String tenantKey(UUID organizationId, String namespace) {
        return "apex:v1:org:" + organizationId + ":" + namespace;
    }

    public <T> T getOrCompute(UUID organizationId, String namespace, Duration ttl, Class<T> type, Supplier<T> loader) {
        String key = tenantKey(organizationId, namespace);
        Optional<T> cached = get(key, type);
        if (cached.isPresent()) {
            return cached.get();
        }
        T fresh = loader.get();
        put(key, fresh, ttl);
        return fresh;
    }

    public <T> Optional<T> get(String key, Class<T> type) {
        StringRedisTemplate redis = redisProvider.getIfAvailable();
        if (redis != null) {
            try {
                String raw = redis.opsForValue().get(key);
                if (raw != null) {
                    return Optional.of(objectMapper.readValue(raw, type));
                }
            } catch (Exception ignored) {
                // Fall back safely to local cache if Redis is temporarily unreachable
            }
        }
        LocalEntry entry = localCache.get(key);
        if (entry != null) {
            if (entry.expiresAt().isAfter(Instant.now())) {
                try {
                    return Optional.of(objectMapper.readValue(entry.json(), type));
                } catch (Exception ignored) {
                    localCache.remove(key);
                }
            } else {
                localCache.remove(key);
            }
        }
        return Optional.empty();
    }

    public void put(String key, Object value, Duration ttl) {
        try {
            String json = objectMapper.writeValueAsString(value);
            localCache.put(key, new LocalEntry(json, Instant.now().plus(ttl)));
            StringRedisTemplate redis = redisProvider.getIfAvailable();
            if (redis != null) {
                try {
                    redis.opsForValue().set(key, json, ttl);
                } catch (Exception ignored) {
                    // Local entry already stored
                }
            }
        } catch (Exception ignored) {
            // Never break request flow on cache serialization issues
        }
    }

    public void evictTenantNamespace(UUID organizationId, String namespace) {
        String key = tenantKey(organizationId, namespace);
        localCache.remove(key);
        StringRedisTemplate redis = redisProvider.getIfAvailable();
        if (redis != null) {
            try {
                redis.delete(key);
            } catch (Exception ignored) {
            }
        }
    }
}

package com.apexai.platform.config;

import java.util.UUID;

/**
 * Thread-bound tenant isolation context holding the authenticated organization ID for the
 * active HTTP request. Cleared deterministically in CorrelationIdFilter.
 */
public final class TenantContext {

    private static final ThreadLocal<UUID> CURRENT_ORG = new ThreadLocal<>();

    private TenantContext() {}

    public static void setOrganizationId(UUID organizationId) {
        if (organizationId == null) {
            CURRENT_ORG.remove();
        } else {
            CURRENT_ORG.set(organizationId);
        }
    }

    public static UUID getOrganizationId() {
        return CURRENT_ORG.get();
    }

    public static void clear() {
        CURRENT_ORG.remove();
    }
}

package com.apexai.platform.config;

import com.apexai.platform.common.OrgRole;
import java.util.UUID;

public record CurrentUser(
    UUID userId,
    String email,
    String fullName,
    UUID organizationId,
    OrgRole role
) {}

package com.apexai.platform.common;

public enum OrgRole {
    OWNER(5),
    ADMIN(4),
    REVIEWER(3),
    DEVELOPER(2),
    ENGINEER(2),
    VIEWER(1);

    private final int level;

    OrgRole(int level) {
        this.level = level;
    }

    public boolean atLeast(OrgRole required) {
        return this.level >= required.level;
    }
}

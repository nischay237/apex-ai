package com.apexai.platform.domain.entity;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "repositories")
public class RepositoryEntity {

    @Id
    private UUID id = UUID.randomUUID();

    @Column(name = "project_id", nullable = false)
    private UUID projectId;

    @Column(name = "organization_id", nullable = false)
    private UUID organizationId;

    @Column(nullable = false, length = 32)
    private String provider = "GITHUB";

    @Column(name = "external_repo_id", length = 128)
    private String externalRepoId;

    @Column(nullable = false, length = 120)
    private String owner;

    @Column(nullable = false, length = 160)
    private String name;

    @Column(name = "full_name", nullable = false, length = 280)
    private String fullName;

    @Column(name = "clone_url", nullable = false, length = 512)
    private String cloneUrl;

    @Column(name = "default_branch", nullable = false, length = 80)
    private String defaultBranch = "main";

    @Column(name = "access_scope", nullable = false, length = 32)
    private String accessScope = "PR_ONLY";

    @Column(name = "encrypted_credential_ref", columnDefinition = "TEXT")
    private String encryptedCredentialRef;

    @Column(name = "last_indexed_at")
    private Instant lastIndexedAt;

    @Column(name = "last_indexed_commit_sha", length = 64)
    private String lastIndexedCommitSha;

    @Column(name = "indexed_chunk_count", nullable = false)
    private int indexedChunkCount = 0;

    @Column(nullable = false, length = 32)
    private String status = "CONNECTED";

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt = Instant.now();

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getProjectId() { return projectId; }
    public void setProjectId(UUID projectId) { this.projectId = projectId; }
    public UUID getOrganizationId() { return organizationId; }
    public void setOrganizationId(UUID organizationId) { this.organizationId = organizationId; }
    public String getProvider() { return provider; }
    public void setProvider(String provider) { this.provider = provider; }
    public String getExternalRepoId() { return externalRepoId; }
    public void setExternalRepoId(String externalRepoId) { this.externalRepoId = externalRepoId; }
    public String getOwner() { return owner; }
    public void setOwner(String owner) { this.owner = owner; }
    public String getName() { return name; }
    public void setName(String name) { this.name = name; }
    public String getFullName() { return fullName; }
    public void setFullName(String fullName) { this.fullName = fullName; }
    public String getCloneUrl() { return cloneUrl; }
    public void setCloneUrl(String cloneUrl) { this.cloneUrl = cloneUrl; }
    public String getDefaultBranch() { return defaultBranch; }
    public void setDefaultBranch(String defaultBranch) { this.defaultBranch = defaultBranch; }
    public String getAccessScope() { return accessScope; }
    public void setAccessScope(String accessScope) { this.accessScope = accessScope; }
    public String getEncryptedCredentialRef() { return encryptedCredentialRef; }
    public void setEncryptedCredentialRef(String encryptedCredentialRef) { this.encryptedCredentialRef = encryptedCredentialRef; }
    public Instant getLastIndexedAt() { return lastIndexedAt; }
    public void setLastIndexedAt(Instant lastIndexedAt) { this.lastIndexedAt = lastIndexedAt; }
    public String getLastIndexedCommitSha() { return lastIndexedCommitSha; }
    public void setLastIndexedCommitSha(String lastIndexedCommitSha) { this.lastIndexedCommitSha = lastIndexedCommitSha; }
    public int getIndexedChunkCount() { return indexedChunkCount; }
    public void setIndexedChunkCount(int indexedChunkCount) { this.indexedChunkCount = indexedChunkCount; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}

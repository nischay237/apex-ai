# ADR-0007: Engineering Evidence Center & Six-State Honesty Contract

- **Status**: Accepted & Implemented (Phase 20)
- **Context**: Enterprise dashboards frequently display misleading green badges when tests, scanners, or external dependencies have not actually run.
- **Decision**: Enforce a strict 6-state taxonomy across database constraints (`V9`), API validation (`EvidenceController`), and UI badges (`EvidenceCenterSection`): `PASSED`, `FAILED`, `NEEDS_REVIEW`, `NOT_EXECUTED`, `NOT_CONFIGURED`, `UNAVAILABLE`, accompanied by downloadable JSON Evidence Packs (`/api/v1/evidence/export`).
- **Consequences**: Verified by `EvidenceCenterIntegrationTest` proving fresh organizations report `NOT_EXECUTED` / `NOT_CONFIGURED` rather than fabricated `PASSED` states.

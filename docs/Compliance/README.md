# Running WeKan under privacy, security and compliance frameworks

> **What this is.** A guide for the operator of a self-hosted WeKan instance.
> It describes the features available in the current software and the operator
> tasks that remain. It is not legal advice or a claim that any organisation
> complies. Whether a deployment complies depends on how it is operated,
> configured and documented.

WeKan supplies software controls. The organisation running it decides the
legal basis for processing, sets retention and encryption requirements,
maintains contracts and processes, and is responsible for the data it places
in boards.

## Current status

| Area | Status in WeKan | Operator responsibility |
| --- | --- | --- |
| GDPR / UK GDPR and data-subject rights | Personal-data access and portability, account deletion, anonymisation, rectification, legal-page version acceptance, and restriction through account deactivation are available. The [personal-data inventory](Data-Inventory.md) identifies stored data and erasure behaviour. | Define lawful bases and response procedures; complete the retention, processor and transfer information for the deployment; answer requests within the applicable deadline. |
| HIPAA / US health-data deployments | The Security Rule controls applicable to software deployments can be enabled: enforceable MFA, password policy, lockout, idle and timed logout, encryption options, administrator audit logging, integrity checks and access reviews. | Establish that the deployment is appropriate for protected health information, sign required Business Associate Agreements, set organisational policies, and configure and review the controls. |
| NIS2 and incident response | 2FA, lockout, session controls, audit and security event logs, vulnerability reporting, `/.well-known/security.txt`, version checks and summarised attack records are available. | Use the legal and incident procedures applicable to the organisation, including notification workflows and risk-management duties. |
| ISO/IEC 27001 and ISO/IEC 27701 | Administrative controls and a compliance checklist are available; no certification or audit is claimed. | Choose and document the management-system controls, evidence and audits required for certification or conformity. |
| SOC 2 | Audit, access, change-integrity and monitoring features support Trust Services Criteria evidence. | Determine the criteria in scope and provide organisational policies, evidence collection, monitoring and an independent audit where required. |
| EU Cyber Resilience Act | Disclosure and release features include `/.well-known/security.txt`, the published support period, and CycloneDX SBOM assets. Applicability can differ for the free project, commercial support, commercial SaaS, bundlers and other organisations. | Make the applicable product-owner or manufacturer determination and follow vulnerability reporting, update, support and documentation obligations. |
| Accessibility | Accessibility settings, axe-core testing, a WCAG 2.2 AA-oriented test set and an accessibility-statement draft are available. | Publish and maintain the correct statement, review the pages and processes in scope, and address findings for the deployment. |
| Cookie and ePrivacy rules | WeKan does not require a cookie banner for its default strictly necessary login token. Optional analytics or other integrations must be reviewed before enabling. | Publish the applicable notice and obtain consent where analytics or a deployment-specific integration changes the technology in use. |

This is the software state, not a complete framework-by-framework legal
assessment. `Admin Panel / Problems / Compliance` provides a read-only checklist
for operator settings. It does not decide whether a row is legally required.

## Personal data

The generated [Data-Inventory.md](Data-Inventory.md) is the source for the
collections, fields, purposes, retention settings and erasure behaviour known
to the application. It is one component of a records-of-processing process:

- the operator decides the lawful basis, purpose and processor relationships;
- the operator lists external services and the locations from which they process
  data;
- retention periods that vary by instance must be written in the privacy notice;
- board content and uploaded files may contain personal or special-category
  data that cannot be identified automatically.

Member Settings / **Privacy and my data** provides:

- Download my data;
- privacy, terms, cookie and imprint pages;
- account deletion or anonymisation controls;
- accepted terms and privacy versions;
- login address history;
- session management.

Administrators can review people, audit actions, export compliance datasets,
and inspect data-access and security summaries. A data-subject export for an
account is audited.

## Recommended deployment settings

Set these environment variables for an instance that handles personal data.
The exact value belongs to the operator's risk assessment and applicable law.

- `REQUIRE_2FA=admins`, or `all` where stronger authentication is required.
- `PASSWORD_MIN_LENGTH=12` or another documented policy, with
  `PASSWORD_MIN_LENGTH_ENFORCE=true` and
  `PASSWORD_CHECK_PWNED=true` where suitable.
- Set `LOGOUT_IDLE_MINUTES` and `LOGOUT_WITH_TIMER` for the workstation and
  organisational context.
- Set `ADMIN_AUDIT_RETENTION_DAYS`; use at least 2190 days when a HIPAA
  deployment requires six-year retention. `0` keeps the log.
- Set `LOGIN_ADDRESS_RETENTION_DAYS` and `ACTIVITIES_RETENTION_DAYS` to the
  shortest periods that meet the deployment's purposes.
- Set `WORKLOAD_ABSENCE_RETENTION_DAYS` when absence data is recorded. Where
  health data is not needed, keep
  `WORKLOAD_ABSENCE_TYPE_RECORDED=false`.
- Configure `BACKUP_PASSPHRASE` and `ATTACHMENTS_PASSPHRASE` if application-
  level encryption is used. The live database also requires disk or volume
  encryption and the instance must use HTTPS.
- Publish the privacy notice and imprint, fill privacy and security contacts,
  and require acceptance for the terms and privacy notice where needed.

Platform setup is described in [Security-Settings.md](../Security/Security-Settings.md).

## Encryption and continuity

WeKan encrypts:

- continuous backups when `CONTINUOUS_BACKUP_PASSPHRASE` is configured;
- scheduled backups and their restore data when `BACKUP_PASSPHRASE` is set;
- new attachments when `ATTACHMENTS_PASSPHRASE` is set.

The live database is not application-encrypted. Store the database and
attachment directories on encrypted storage, encrypt or restrict every backup,
and serve WeKan over HTTPS. Review the applicable key-management, restore,
backup, disaster-recovery and evidence-retention procedures.

## Processors and contracts

The hosting provider and any service that receives or stores WeKan data act
under the operator's contracts and instructions. With processors, document:

- the processing purpose and categories of data;
- the hosting and transfer locations;
- access and deletion responsibilities;
- incident handling;
- subcontractors;
- return or deletion at the end of the relationship.

GDPR controllers use a data processing agreement where required. HIPAA covered
entities and business associates use a Business Associate Agreement where
required. WeKan software has no visibility into data hosted by an operator.

## Disclosure and incident handling

- Security reports follow [SECURITY.md](../../SECURITY.md).
- Set a security contact so `/.well-known/security.txt` is published.
- Use the vulnerability support period and release SBOM for risk decisions.
- Review `Admin Panel / Problems / Security`, Integrity, Data access and
  Compliance.
- Keep incident and vulnerability procedures outside the software and update
  them when the applicable law or product role changes.

## Official sources

[Sources.md](Sources.md) lists the official and standard sources used for the
compliance documentation. The sources and legal texts remain subject to
jurisdiction-specific implementation and amendments; verify the current text
for every deployment.

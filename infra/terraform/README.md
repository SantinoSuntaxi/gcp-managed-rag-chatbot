# infra/terraform — Infraestructura como código

Despliega **todo** el proyecto en un proyecto GCP nuevo. Guía completa:
[docs/MANUAL_IMPLEMENTACION.md](../../docs/MANUAL_IMPLEMENTACION.md).

## Qué crea

| Archivo | Recursos |
|---|---|
| `apis.tf` | Habilita todas las APIs |
| `iam.tf` | Service Accounts (mínimo privilegio) + roles |
| `data.tf` | GCS, Firestore (+TTL), Artifact Registry, BigQuery, Secret Manager |
| `search.tf` | Vertex AI Search Data Store + App de Chat (crea el agente CX) |
| `cloudrun.tf` | 3 servicios (chat-bff, kb-sync, ingestion) con ingress seguro |
| `eventarc.tf` | Trigger GCS → kb-sync |
| `network.tf` | Load Balancer + Serverless NEG + SSL + Cloud Armor (geo EC / IP empresa) |
| `cicd.tf` | Workload Identity Federation para GitHub Actions (sin llaves) |
| `outputs.tf` | URLs, IDs, IP del LB, datos para el CI |

## Uso rápido

```bash
cp terraform.tfvars.example terraform.tfvars   # editar con tus valores
terraform init
terraform validate
terraform plan      # revisar SIEMPRE antes de aplicar
terraform apply
```

## Notas

- **No crea el proyecto GCP** (eso lo haces tú una vez + enlazar billing).
- El primer apply usa imagen **placeholder**; el CI/CD la reemplaza por la real.
- Recursos de Vertex AI Search usan el **provider beta**; revisa el `plan`.
- **núcleo crítico:** `network.tf` (Cloud Armor). Revisa el plan manualmente.

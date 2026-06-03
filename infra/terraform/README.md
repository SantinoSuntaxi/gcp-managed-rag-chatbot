# infra/terraform

Infraestructura como código. **Un proyecto GCP por entorno** (dev/stg/prod);
selecciona con `-var-file` distintos. Estado en backend GCS (activar en T-003).

## Archivos

- `main.tf` — providers, APIs habilitadas, bucket KB, dataset BQ.
- `armor.tf` — Cloud Armor (geo EC + allow-list IPs empresa). **Núcleo crítico.**
- `variables.tf` / `terraform.tfvars.example` — parámetros por entorno.
- (pendientes) `cloud_run.tf`, `wif.tf`, `datastore.tf` — se añaden en sus fases.

## Uso

```bash
cp terraform.tfvars.example dev.tfvars   # editar con valores reales (NO commitear)
terraform init
terraform plan  -var-file=dev.tfvars
terraform apply -var-file=dev.tfvars
```

> Revisar siempre el `plan` de `armor.tf` manualmente: un error aquí abre o cierra
> el acceso a producción. Ver ADR-0005.

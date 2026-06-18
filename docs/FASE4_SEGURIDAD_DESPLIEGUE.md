# Fase 4 — Seguridad de despliegue (Cloud Armor + Load Balancer + hardening)

> Pasos para exponer la app al mundo de forma segura. Lo de **código** ya está
> corregido y probado (ver abajo). Lo de **infraestructura** son pasos de GCP que
> generan costo (~$36/mes) y se ejecutan al desplegar — requieren tu confirmación.

---

## ✅ Ya corregido y probado en el código (esta sesión)

| Hueco | Corrección | Probado |
|---|---|---|
| `/session` sin rate-limit (fábrica de sesiones) | Rate-limit por IP (30/min) | ✅ |
| Payloads gigantes (DoS) | Mensaje máx 4000 chars, token máx 2000 | ✅ |
| Sniffing de tipo de contenido | Cabecera `X-Content-Type-Options: nosniff` | ✅ |
| Arrancar con secreto débil en prod | Hardening: `gcp` no arranca con `SESSION_SIGNING_KEY` débil | ✅ |

---

## 🔴 Huecos de despliegue a cerrar (infraestructura, no código)

### 1. CRÍTICO — Bloquear la URL pública de Cloud Run

Sin esto, la URL `*.run.app` queda abierta y los atacantes **saltan Cloud Armor**.

```bash
gcloud run services update chat-bff --region=southamerica-west1 \
  --ingress=internal-and-cloud-load-balancing
```

### 2. Secretos a Secret Manager (no llaves, no valores de dev)

```bash
# Generar y guardar secretos fuertes
echo -n "$(openssl rand -base64 32)" | gcloud secrets create session-signing-key --data-file=-
echo -n "$(openssl rand -base64 32)" | gcloud secrets create auth-secret --data-file=-
# Cloud Run los lee como variables (sin archivos de llave):
#   gcloud run services update chat-bff --set-secrets=SESSION_SIGNING_KEY=session-signing-key:latest
```

> En prod, `chat-bff` y `kb-sync` usan la **service account adjunta de Cloud Run**
> (sin `gcp-key.json`). El archivo de llave es solo para el demo local.

### 3. `WIDGET_ALLOWED_ORIGINS` = dominio real de la telco

```bash
gcloud run services update chat-bff --region=southamerica-west1 \
  --set-env-vars="WIDGET_ALLOWED_ORIGINS=https://www.telco.com.ec"
```

---

## Cloud Armor + Load Balancer (qué activar — mínimo efectivo)

### chat-bff (público): geo Ecuador + anti-DDoS

```bash
PROJECT=my-gcp-project-dev; REGION=southamerica-west1

gcloud compute addresses create chat-ip --global
gcloud compute network-endpoint-groups create chat-neg --region=$REGION \
  --network-endpoint-type=serverless --cloud-run-service=chat-bff
gcloud compute backend-services create chat-backend --global
gcloud compute backend-services add-backend chat-backend --global \
  --network-endpoint-group=chat-neg --network-endpoint-group-region=$REGION

# Política de Cloud Armor
gcloud compute security-policies create armor-chat --description="chat: solo EC + anti-DDoS"
gcloud compute security-policies rules create 1000 --security-policy=armor-chat \
  --expression="origin.region_code == 'EC'" --action=allow
gcloud compute security-policies rules create 2000 --security-policy=armor-chat \
  --src-ip-ranges="*" --action=rate-based-ban \
  --rate-limit-threshold-count=100 --rate-limit-threshold-interval-sec=60 \
  --ban-duration-sec=600 --conform-action=allow --exceed-action=deny-429 --enforce-on-key=IP
gcloud compute security-policies rules update 2147483647 --security-policy=armor-chat --action=deny-403
gcloud compute backend-services update chat-backend --global --security-policy=armor-chat

# Publicar (certificado SSL gestionado + proxy + forwarding rule)
gcloud compute ssl-certificates create chat-cert --domains=chat.telco.com.ec --global
gcloud compute url-maps create chat-lb --default-service=chat-backend
gcloud compute target-https-proxies create chat-proxy --url-map=chat-lb --ssl-certificates=chat-cert
gcloud compute forwarding-rules create chat-fr --global \
  --target-https-proxy=chat-proxy --address=chat-ip --ports=443
```

### ingestion (interno): IP allow-list + IAP

Igual que arriba pero la política usa IPs de la empresa, y se activa IAP:
```bash
gcloud compute security-policies create armor-ingesta --description="ingesta: solo IPs empresa"
gcloud compute security-policies rules create 1000 --security-policy=armor-ingesta \
  --src-ip-ranges="200.0.0.0/24" --action=allow   # ← rangos reales de la empresa
gcloud compute security-policies rules update 2147483647 --security-policy=armor-ingesta --action=deny-403
# + activar IAP en el backend de ingesta (login por usuario encima del filtro IP)
gcloud iap web enable --resource-type=backend-services --service=ingesta-backend
```

### Lo que NO se activa (evita costo/complejidad innecesaria)

- ❌ WAF OWASP completo — el BFF ya valida input y no corre SQL
- ❌ Adaptive Protection (DDoS con ML) — para tráfico masivo
- ❌ Bot Management / reCAPTCHA Enterprise — costo extra, v2
- ❌ Managed Protection Plus ($3,000/mes) — para grandes empresas

---

## Costos del borde

| Componente | Mensual |
|---|---|
| Cloud Armor (2 políticas) | $10 |
| Cloud Armor (~6 reglas) | $6 |
| Cloud Armor (evaluación 50k req) | ~$0.04 |
| Load Balancer (forwarding + proceso) | ~$20 |
| IAP | $0 |
| **TOTAL** | **~$36/mes** |

---

## Recomendación de orden (Fase 4)

```
1. Cerrar ingress de Cloud Run (CRÍTICO) — sin esto Armor es inútil
2. Secretos a Secret Manager + WIDGET_ALLOWED_ORIGINS real
3. Cloud Run usa su SA adjunta (quitar gcp-key.json)
4. LB + Cloud Armor: geo EC + rate-ban (chat) | IP allow + IAP (ingesta)
5. Codificar todo en Terraform (infra/terraform/armor.tf) para reproducibilidad
```

> **Estos pasos generan ~$36/mes y crean recursos en GCP.** No los ejecuté: requieren
> tu confirmación explícita porque tienen costo recurrente. El código ya está listo.

---

## ¿gcloud o consola? (respuesta)

Todo esto — incluido lo que ya hiciste a mano (Data Store, App de Chat) — **se puede
hacer con gcloud/Terraform**. Recomendado: aprender con gcloud, luego codificar en
Terraform para que sea reproducible (multi-ambiente, multi-tenant). Lo único realmente
"manual" es el diseño del playbook del agente, que igual se exporta como JSON.

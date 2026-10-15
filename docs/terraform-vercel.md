# Terraform para proyectos Vercel

La configuración de `infra/terraform` administra únicamente la existencia y
el nombre de estos proyectos Vercel ya creados:

- `web-sapisco`
- `api-sapisco-tickets`
- `api-sapisco-reports`

## Evidencia de importación

Los tres proyectos fueron creados manualmente en Vercel antes de esta
configuración. Terraform no los creó: se incorporaron al estado mediante
`terraform import`. Después de completar las tres importaciones, la ejecución
de `terraform plan` devolvió:

```text
No changes. Your infrastructure matches the configuration.
```

Esta evidencia demuestra que la configuración versionada coincide con la
infraestructura importada en ese momento; no demuestra que Terraform haya
creado los proyectos ni que gestione variables de entorno, secretos o
dominios.

Conserva el repositorio GitHub `PaulBaFi/web-sapisco`, la rama `main`, los
frameworks y los directorios raíz importados. En web también declara el
install command real `npm ci --include=optional`. No administra variables de
entorno, secretos, dominios, despliegues ni credenciales. Si el plan muestra
una diferencia adicional, no se debe aplicar; se documenta y se contrasta con
el estado remoto antes de añadir configuración.

## Versiones y documentación oficial

- Terraform: `>= 1.9.0, < 2.0.0`.
- Provider `vercel/vercel`: `5.21.1`, fijado en `versions.tf` y
  `.terraform.lock.hcl`.
- [Provider Vercel: configuración y `VERCEL_API_TOKEN`](https://registry.terraform.io/providers/vercel/vercel/latest/docs)
- [`vercel_project`: esquema e importación](https://registry.terraform.io/providers/vercel/vercel/latest/docs/resources/project)
- [Instalación oficial de Terraform](https://developer.hashicorp.com/terraform/install)
- [Comando oficial `terraform import`](https://developer.hashicorp.com/terraform/cli/commands/import)

El provider documenta la importación con el ID de proyecto (`prj_...`) o con
`team_id/project_id`. Los dominios existentes no se eliminan por no declarar
recursos de dominio; continuarán siendo configuración remota no gestionada en
esta etapa. `node_version` y otros atributos marcados como calculados por el
provider se dejan fuera para que Vercel conserve sus valores actuales.

## Preparación en Windows PowerShell

Instala Terraform con WinGet y abre una nueva PowerShell:

```powershell
winget install --id Hashicorp.Terraform -e
terraform version
```

Obtén un token en la sección **Tokens** de la cuenta Vercel. No lo escribas en
un archivo ni lo incluyas en comandos guardados. Para la sesión actual:

```powershell
$env:VERCEL_API_TOKEN = Read-Host "VERCEL_API_TOKEN"
```

Comprueba que Terraform ve la variable sin imprimir su valor:

```powershell
[bool]$env:VERCEL_API_TOKEN
```

El token solo se usa localmente para Terraform. No se configura en Terraform,
GitHub Actions, `.tfvars` ni el estado del repositorio.

## Obtener IDs e importar

En cada proyecto, abre **Vercel Dashboard → Project → Settings → General** y
copia el **Project ID** real. También puedes confirmar los nombres y el equipo
desde **Projects**. No sustituyas estos IDs por los nombres.

Desde la raíz del repositorio:

```powershell
cd .\infra\terraform
Copy-Item .\terraform.tfvars.example .\terraform.tfvars
terraform init
terraform fmt -check
terraform validate
```

Si los proyectos pertenecen a un equipo, edita `terraform.tfvars` y coloca el
ID o slug real en `vercel_team_id`. Para una cuenta personal, deja `null`.

Importa cada proyecto usando los IDs reales:

```powershell
terraform import vercel_project.web prj_REEMPLAZAR_WEB
terraform import vercel_project.tickets prj_REEMPLAZAR_TICKETS
terraform import vercel_project.reports prj_REEMPLAZAR_REPORTS
```

Para un equipo, usa este formato en cada comando:

```powershell
terraform import vercel_project.web team_REEMPLAZAR/prj_REEMPLAZAR_WEB
```

Después de importar, revisa antes de cualquier aplicación:

```powershell
terraform plan -var-file=.\terraform.tfvars -out=.\import-review.tfplan
terraform show .\import-review.tfplan
```

El objetivo es un plan sin cambios de infraestructura. Si aparecen cambios
en el repositorio, el directorio raíz, dominios u otra configuración, detén el
proceso y compara con el Dashboard. No uses `ignore_changes = all` para
silenciar diferencias; explica cada diferencia y agrega solo los valores
reales que se quieran gestionar.

Cada recurso incluye `prevent_destroy = true`. Esto bloquea un plan de
destrucción generado por Terraform mientras el recurso siga declarado, pero
no impide borrar el proyecto desde el Dashboard, la CLI u otra configuración,
ni protege contra la pérdida del estado. Por eso el estado y los planes están
excluidos de Git y deben almacenarse posteriormente en un backend protegido.

No ejecutes `terraform apply` ni `terraform destroy` como parte de esta etapa.

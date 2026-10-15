resource "vercel_project" "web" {
  name            = var.web_project_name
  framework       = "astro"
  root_directory  = null
  install_command = "npm ci --include=optional"

  git_repository = {
    type              = "github"
    repo              = "PaulBaFi/web-sapisco"
    production_branch = "main"
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "vercel_project" "tickets" {
  name           = var.tickets_project_name
  framework      = "container"
  root_directory = "services/tickets"

  git_repository = {
    type              = "github"
    repo              = "PaulBaFi/web-sapisco"
    production_branch = "main"
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "vercel_project" "reports" {
  name           = var.reports_project_name
  framework      = "container"
  root_directory = "services/reports"

  git_repository = {
    type              = "github"
    repo              = "PaulBaFi/web-sapisco"
    production_branch = "main"
  }

  lifecycle {
    prevent_destroy = true
  }
}

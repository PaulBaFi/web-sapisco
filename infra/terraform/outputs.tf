output "vercel_project_ids" {
  description = "IDs of the imported Vercel projects."
  value = {
    web     = vercel_project.web.id
    tickets = vercel_project.tickets.id
    reports = vercel_project.reports.id
  }
}

output "vercel_project_names" {
  description = "Names of the Vercel projects managed by this root module."
  value = {
    web     = vercel_project.web.name
    tickets = vercel_project.tickets.name
    reports = vercel_project.reports.name
  }
}

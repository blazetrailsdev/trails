output "url" { value = "https://${var.domain_name}" }
output "ecr_repository_url" { value = aws_ecr_repository.app.repository_url }
output "cluster_name" { value = aws_ecs_cluster.main.name }
output "private_subnets" { value = aws_subnet.private[*].id }
output "app_security_group" { value = aws_security_group.app.id }
output "db_proxy_endpoint" { value = aws_db_proxy.main.endpoint }
output "uploads_bucket" { value = aws_s3_bucket.uploads.bucket }

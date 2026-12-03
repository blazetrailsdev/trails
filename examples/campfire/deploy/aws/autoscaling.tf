# Web: scale out fast on requests per task or CPU, whichever asks for more tasks;
# scale in slowly so a traffic dip between HN refreshes does not drop live websockets.
resource "aws_appautoscaling_target" "web" {
  service_namespace  = "ecs"
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.web.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  min_capacity       = var.web_min_tasks
  max_capacity       = var.web_max_tasks
}

resource "aws_appautoscaling_policy" "web_cpu" {
  name               = "${var.name}-web-cpu"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.web.service_namespace
  resource_id        = aws_appautoscaling_target.web.resource_id
  scalable_dimension = aws_appautoscaling_target.web.scalable_dimension

  target_tracking_scaling_policy_configuration {
    target_value       = 55
    scale_out_cooldown = 60
    scale_in_cooldown  = 600
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}

resource "aws_appautoscaling_policy" "web_requests" {
  name               = "${var.name}-web-requests"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.web.service_namespace
  resource_id        = aws_appautoscaling_target.web.resource_id
  scalable_dimension = aws_appautoscaling_target.web.scalable_dimension

  target_tracking_scaling_policy_configuration {
    # Tune after a load test: requests per task per minute at ~55% CPU.
    target_value       = 1500
    scale_out_cooldown = 60
    scale_in_cooldown  = 600
    predefined_metric_specification {
      predefined_metric_type = "ALBRequestCountPerTarget"
      resource_label         = "${aws_lb.main.arn_suffix}/${aws_lb_target_group.web.arn_suffix}"
    }
  }
}

resource "aws_appautoscaling_policy" "web_memory" {
  name               = "${var.name}-web-memory"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.web.service_namespace
  resource_id        = aws_appautoscaling_target.web.resource_id
  scalable_dimension = aws_appautoscaling_target.web.scalable_dimension

  target_tracking_scaling_policy_configuration {
    # Open websockets cost memory more than CPU.
    target_value       = 70
    scale_out_cooldown = 60
    scale_in_cooldown  = 600
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageMemoryUtilization"
    }
  }
}

# Jobs: web push fan-out and webhooks arrive in bursts with each busy room.
resource "aws_appautoscaling_target" "jobs" {
  service_namespace  = "ecs"
  resource_id        = "service/${aws_ecs_cluster.main.name}/${aws_ecs_service.jobs.name}"
  scalable_dimension = "ecs:service:DesiredCount"
  min_capacity       = var.jobs_min_tasks
  max_capacity       = var.jobs_max_tasks
}

resource "aws_appautoscaling_policy" "jobs_cpu" {
  name               = "${var.name}-jobs-cpu"
  policy_type        = "TargetTrackingScaling"
  service_namespace  = aws_appautoscaling_target.jobs.service_namespace
  resource_id        = aws_appautoscaling_target.jobs.resource_id
  scalable_dimension = aws_appautoscaling_target.jobs.scalable_dimension

  target_tracking_scaling_policy_configuration {
    target_value       = 60
    scale_out_cooldown = 60
    scale_in_cooldown  = 300
    predefined_metric_specification {
      predefined_metric_type = "ECSServiceAverageCPUUtilization"
    }
  }
}

resource "aws_cloudwatch_metric_alarm" "web_5xx" {
  alarm_name          = "${var.name}-web-5xx"
  namespace           = "AWS/ApplicationELB"
  metric_name         = "HTTPCode_Target_5XX_Count"
  dimensions          = { LoadBalancer = aws_lb.main.arn_suffix, TargetGroup = aws_lb_target_group.web.arn_suffix }
  statistic           = "Sum"
  period              = 60
  evaluation_periods  = 3
  threshold           = 25
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "notBreaching"
}

resource "aws_cloudwatch_metric_alarm" "db_acu" {
  alarm_name          = "${var.name}-db-near-max-acu"
  namespace           = "AWS/RDS"
  metric_name         = "ServerlessDatabaseCapacity"
  dimensions          = { DBClusterIdentifier = aws_rds_cluster.main.id }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 5
  threshold           = var.db_max_acu * 0.85
  comparison_operator = "GreaterThanThreshold"
}

# Launch window: raise the web floor 2h before the post and hold it for 48h, then fall
# back to web_min_tasks. Target tracking still scales above the floor either way.
locals {
  prewarm_at     = timeadd(var.launch_at, "-2h")
  launch_ends_at = timeadd(var.launch_at, "48h")
}

resource "aws_appautoscaling_scheduled_action" "web_prewarm" {
  name               = "${var.name}-web-prewarm"
  service_namespace  = aws_appautoscaling_target.web.service_namespace
  resource_id        = aws_appautoscaling_target.web.resource_id
  scalable_dimension = aws_appautoscaling_target.web.scalable_dimension
  schedule           = "at(${formatdate("YYYY-MM-DD'T'hh:mm:ss", local.prewarm_at)})"

  scalable_target_action {
    min_capacity = var.launch_web_min_tasks
    max_capacity = var.web_max_tasks
  }
}

resource "aws_appautoscaling_scheduled_action" "web_settle" {
  name               = "${var.name}-web-settle"
  service_namespace  = aws_appautoscaling_target.web.service_namespace
  resource_id        = aws_appautoscaling_target.web.resource_id
  scalable_dimension = aws_appautoscaling_target.web.scalable_dimension
  schedule           = "at(${formatdate("YYYY-MM-DD'T'hh:mm:ss", local.launch_ends_at)})"

  scalable_target_action {
    min_capacity = var.web_min_tasks
    max_capacity = var.web_max_tasks
  }

  depends_on = [aws_appautoscaling_scheduled_action.web_prewarm]
}

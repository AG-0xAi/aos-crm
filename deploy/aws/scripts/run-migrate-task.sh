#!/usr/bin/env bash
# Runs the one-off migrate task and fails if it does not exit 0.
# Run from deploy/aws after terraform init.
set -euo pipefail

cluster=$(terraform output -raw ecs_cluster_name)
subnets=$(terraform output -json private_subnet_ids | tr -d '[]" ')
security_group=$(terraform output -raw ecs_tasks_security_group_id)

task_arn=$(aws ecs run-task \
  --cluster "$cluster" \
  --task-definition "$(terraform output -raw ecs_migrate_task_definition_arn)" \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[$subnets],securityGroups=[$security_group],assignPublicIp=DISABLED}" \
  --query 'tasks[0].taskArn' --output text)

aws ecs wait tasks-stopped --cluster "$cluster" --tasks "$task_arn"

exit_code=$(aws ecs describe-tasks --cluster "$cluster" --tasks "$task_arn" \
  --query 'tasks[0].containers[0].exitCode' --output text)
if [ "$exit_code" != "0" ]; then
  echo "migrate task exited with $exit_code, see the migrate log group"
  exit 1
fi

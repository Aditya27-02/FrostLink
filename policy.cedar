// Cedar decisions are enforced on every state-changing server request.
@id("coordinator-plan")
permit(principal, action == Action::"plan", resource)
when { principal.role == "coordinator" };

@id("volunteer-claim")
permit(principal, action == Action::"claim", resource)
when { principal.role == "volunteer" && resource.status == "offered" };

@id("owner-deliver")
permit(principal, action == Action::"deliver", resource)
when { principal.role == "volunteer" && resource.status == "claimed" && resource.assignee == principal.id };

@id("owner-release")
permit(principal, action == Action::"release", resource)
when { principal.role == "volunteer" && resource.status == "claimed" && resource.assignee == principal.id };

@id("closed-delivery")
forbid(principal, action in [Action::"claim", Action::"release", Action::"deliver"], resource)
when { resource.status == "delivered" };

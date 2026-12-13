-- Internal helper and trigger functions are not part of the public API.
-- Triggers still fire (execute rights are only checked when a trigger is created),
-- and signed-in staff keep the helpers that the row level security policies call.

revoke execute on function public.guard_operator(), public.log_change(), public.set_audit_fields(),
  public.keep_one_owner() from anon, authenticated, public;
revoke execute on function public.is_staff(), public.is_owner(), public.staff_role(), public.staff_name()
  from anon, public;
grant execute on function public.is_staff(), public.is_owner(), public.staff_role(), public.staff_name()
  to authenticated;

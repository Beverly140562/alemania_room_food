import { supabase } from './supabase.js';

export async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Staff sign-in required.' });

    const { data: authData, error: authError } = await supabase.auth.getUser(token);
    if (authError || !authData?.user) return res.status(401).json({ error: 'Invalid or expired session.' });

    const { data: profile, error } = await supabase
      .from('staff_profiles').select('id, auth_user_id, display_name, role, is_active')
      .eq('auth_user_id', authData.user.id).maybeSingle();

    if (error || !profile || !profile.is_active) {
      return res.status(403).json({ error: 'Staff profile is inactive or not configured.' });
    }
    req.staff = { ...profile, email: authData.user.email };
    next();
  } catch (e) {
    next(e);
  }
}

export const allowRoles = (...roles) => (req, res, next) => {
  if (!req.staff || !roles.includes(req.staff.role)) {
    return res.status(403).json({
      error: 'You do not have permission for this action.',
      your_role: req.staff?.role || null,
      allowed_roles: roles
    });
  }

  next();
};

// reset-admin.js — lists the admin accounts and (optionally) resets one password.
//
//   node reset-admin.js                         -> shows every admin email
//   node reset-admin.js you@email.com NewPass123 -> sets that admin's password
//   node reset-admin.js old@email NewPass123 new@email -> also changes the admin's login email
//
// Run it from the server folder, with the server stopped or running (either is fine).
require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('./db');
const { endOtherSessions } = require('./sessions');

const [email, newPassword, newEmail] = process.argv.slice(2);
const admins = db.prepare("SELECT id, full_name, email FROM users WHERE role = 'admin'").all();

if (!email) {
  if (!admins.length) console.log('No admin accounts exist yet. Run:  node seed.js');
  else { console.log('Admin accounts in this database:'); admins.forEach(a => console.log('  -', a.email)); }
  console.log('\nTo reset a password:  node reset-admin.js <admin-email> <new-password>');
  process.exit(0);
}
if (!newPassword || newPassword.length < 8) {
  console.log('Please give a new password of at least 8 characters.'); process.exit(1);
}
const target = admins.find(a => a.email.toLowerCase() === email.toLowerCase());
if (!target) {
  console.log('No admin with that email. Admins found:', admins.map(a => a.email).join(', ') || 'none'); process.exit(1);
}
db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(newPassword, 10), target.id);
endOtherSessions(target.id); // log out every device
let finalEmail = target.email;
if (newEmail) {
  const clash = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(newEmail.toLowerCase(), target.id);
  if (clash) { console.log('Another account already uses that email.'); process.exit(1); }
  db.prepare('UPDATE users SET email = ? WHERE id = ?').run(newEmail.toLowerCase(), target.id);
  finalEmail = newEmail.toLowerCase();
}
console.log(`Done. ${finalEmail} can now log in with the new password.`);

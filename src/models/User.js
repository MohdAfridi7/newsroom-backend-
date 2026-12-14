import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
const s = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: { type: String, required: true, select: false },
  role: { type: String, default: 'contributor', index: true },
  active: { type: Boolean, default: true },
  avatar: { type: mongoose.Schema.Types.ObjectId, ref: 'Media' },
  refreshTokens: { type: [{ hash: String, expires: Date }], select: false, default: [] },
  lastLogin: Date,
}, { timestamps: true });
s.pre('save', async function () { if (this.isModified('password')) this.password = await bcrypt.hash(this.password, 12); });
s.methods.compare = function (p) { return bcrypt.compare(p, this.password); };
s.set('toJSON', { transform: (_, r) => { delete r.password; delete r.refreshTokens; delete r.__v; return r; } });
export default mongoose.model('User', s);

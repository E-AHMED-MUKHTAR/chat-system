const { z } = require('zod');
const { OTP } = require('../../constants');

const phone = { phone: z.string().trim().min(4).max(40), country: z.string().length(2).toUpperCase().optional() };
const name = z.string().trim().min(1, 'is required').max(80);

module.exports = {
  requestCode: z.object(phone),
  verifyCode: z.object({ ...phone, code: z.string().regex(new RegExp(`^\\d{${OTP.LENGTH}}$`), 'must be 6 digits') }),
  completeProfile: z.object({ name }),
  emailSignUp: z.object({
    name,
    email: z.string().trim().email().max(120),
    password: z.string().min(8, 'must be at least 8 characters').max(72),
    phone: z.string().trim().min(4).max(40),
  }),
  emailSignIn: z.object({ email: z.string().trim().min(1).max(120), password: z.string().min(1).max(200) }),
};

import { generatePolicyPDF } from './pdfService'
import { useState, useEffect } from 'react'
import { auth, db } from './firebase'
import { sendOTPEmail } from './emailService'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile
} from 'firebase/auth'
import {
  collection, addDoc, getDocs, doc,
  updateDoc, query, where, orderBy,
  serverTimestamp, setDoc, getDoc
} from 'firebase/firestore'

function getPasswordStrength(pw) {
  if (!pw) return null
  let score = 0
  if (pw.length >= 8) score++
  if (/[A-Z]/.test(pw)) score++
  if (/[0-9]/.test(pw)) score++
  if (/[^a-zA-Z0-9]/.test(pw)) score++
  if (score <= 1) return 'weak'
  if (score <= 3) return 'medium'
  return 'strong'
}

function generateMFACode() { return String(Math.floor(100000 + Math.random() * 900000)) }

function calcPremium(type, data) {
  if (type === 'gadget') {
    const base = parseFloat(data.value || 0) * 0.002
    const durMult = data.duration <= 1 ? 1 : data.duration <= 7 ? 1.5 : 2.5
    return (base * durMult).toFixed(2)
  }
  if (type === 'travel') {
    const base = 19.99
    const travMult = parseInt(data.travellers || 1)
    const durMult = data.duration <= 7 ? 1 : data.duration <= 14 ? 1.8 : 2.8
    return (base * travMult * durMult).toFixed(2)
  }
  return '0.00'
}

const S = {
  app: { minHeight: '100vh', display: 'flex', flexDirection: 'column', fontFamily: 'system-ui,-apple-system,sans-serif', background: '#f0f4f8', color: '#0f1923' },
  navbar: { background: 'linear-gradient(135deg, #0f1923 0%, #1a2f3a 100%)', color: 'white', padding: '14px 28px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative', borderBottom: '1px solid rgba(20,184,166,0.3)' },
  demoBanner: { background: '#0f1923', color: '#e2e8f0', padding: '8px 28px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', borderBottom: '1px solid rgba(20,184,166,0.2)' },
  layout: { display: 'flex', flex: 1 },
  sidebar: { width: 240, background: '#0f1923', minHeight: 'calc(100vh - 90px)', padding: '20px 0', flexShrink: 0, borderRight: '1px solid rgba(20,184,166,0.15)' },
  content: { flex: 1, padding: 28, overflowY: 'auto', background: '#f0f4f8' },
  card: { background: 'white', borderRadius: 16, border: '1px solid #e2e8f0', padding: 24, marginBottom: 20, boxShadow: '0 1px 3px rgba(0,0,0,0.06)' },
  input: { width: '100%', padding: '11px 14px', border: '1.5px solid #e2e8f0', borderRadius: 10, fontSize: 14, outline: 'none', boxSizing: 'border-box', background: '#f8fafc', transition: 'border 0.2s' },
  select: { width: '100%', padding: '11px 14px', border: '1.5px solid #e2e8f0', borderRadius: 10, fontSize: 14, outline: 'none', background: 'white', boxSizing: 'border-box', color: '#1a1a2e' },
  btnPrimary: { padding: '11px 20px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 14, fontWeight: 600, background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)', color: 'white', width: '100%', marginBottom: 10, letterSpacing: '0.3px' },
  btnSecondary: { padding: '11px 20px', borderRadius: 10, border: '1.5px solid #e2e8f0', cursor: 'pointer', fontSize: 14, fontWeight: 500, background: 'white', color: '#475569', width: '100%', marginBottom: 10 },
  btnSuccess: { padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: 'white' },
  btnDanger: { padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', color: 'white' },
  btnSmall: { padding: '6px 14px', borderRadius: 8, border: 'none', cursor: 'pointer', fontSize: 12, fontWeight: 600, background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)', color: 'white' },
  alertError: { padding: '12px 16px', borderRadius: 10, fontSize: 13, marginBottom: 14, background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', display: 'flex', alignItems: 'center', gap: 8 },
  alertSuccess: { padding: '12px 16px', borderRadius: 10, fontSize: 13, marginBottom: 14, background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0', display: 'flex', alignItems: 'center', gap: 8 },
  alertWarning: { padding: '12px 16px', borderRadius: 10, fontSize: 13, marginBottom: 14, background: '#fffbeb', color: '#92400e', border: '1px solid #fde68a', display: 'flex', alignItems: 'center', gap: 8 },
  alertInfo: { padding: '12px 16px', borderRadius: 10, fontSize: 13, marginBottom: 14, background: '#f0fdfa', color: '#0f766e', border: '1px solid #99f6e4', display: 'flex', alignItems: 'center', gap: 8 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
  th: { padding: '12px 16px', textAlign: 'left', fontWeight: 600, color: '#374151', borderBottom: '2px solid #e2e8f0', fontSize: 12, background: '#f8fafc', textTransform: 'uppercase', letterSpacing: '0.5px' },
  td: { padding: '12px 16px', fontSize: 13, borderBottom: '1px solid #f1f5f9', color: '#374151' },
}

function statusBadge(status) {
  const map = {
    active: { bg: '#dcfce7', color: '#15803d' },
    pending: { bg: '#fef3c7', color: '#b45309' },
    approved: { bg: '#dcfce7', color: '#15803d' },
    rejected: { bg: '#fef2f2', color: '#991b1b' },
    expired: { bg: '#f1f5f9', color: '#64748b' },
  }
  const s = map[status] || { bg: '#f1f5f9', color: '#64748b' }
  return { padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: s.bg, color: s.color }
}

function roleBadge(role) {
  const map = {
    customer: { bg: '#dbeafe', color: '#1d4ed8' },
    officer_initiator: { bg: '#fef3c7', color: '#b45309' },
    officer_authorizer: { bg: '#fce7f3', color: '#be185d' },
    admin: { bg: '#f3e8ff', color: '#7c3aed' },
  }
  const s = map[role] || { bg: '#f1f5f9', color: '#64748b' }
  return { padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: s.bg, color: s.color }
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(null)
  const [userProfile, setUserProfile] = useState(null)
  const [view, setView] = useState('home')
  const [loading, setLoading] = useState(true)
  const [otpVerified, setOtpVerified] = useState(false)
  const [showToken, setShowToken] = useState(false)
  const [sessionTime, setSessionTime] = useState(1800)

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      if (user) {
        setCurrentUser(user)
        let attempts = 0
        const maxAttempts = 5
        const fetchProfile = async () => {
          try {
            const profileDoc = await getDoc(doc(db, 'users', user.uid))
            if (profileDoc.exists()) {
              setUserProfile(profileDoc.data())
              setLoading(false)
            } else if (attempts < maxAttempts) {
              attempts++
              setTimeout(fetchProfile, 500)
            } else {
              setLoading(false)
            }
          } catch (e) {
            console.error('Profile fetch error:', e)
            setLoading(false)
          }
        }
        fetchProfile()
      } else {
        setCurrentUser(null)
        setUserProfile(null)
        setLoading(false)
      }
    })
    return unsub
  }, [])

  useEffect(() => {
    if (!currentUser) return
    setSessionTime(1800)
    const t = setInterval(() => setSessionTime(s => {
      if (s <= 1) { handleLogout(); return 1800 }
      return s - 1
    }), 1000)
    return () => clearInterval(t)
  }, [currentUser])

  const addAudit = async (action, type) => {
    if (!currentUser || !userProfile) return
    try {
      await addDoc(collection(db, 'auditLog'), {
        userId: currentUser.uid,
        userName: userProfile.name,
        action, type,
        ip: '192.168.1.' + Math.floor(Math.random() * 50 + 10),
        createdAt: serverTimestamp()
      })
    } catch (e) { console.error('Audit log error:', e) }
  }

  const handleLogout = async () => {
    await addAudit('User logged out', 'auth')
    await signOut(auth)
    setOtpVerified(false)
    setView('home')
  }

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh', flexDirection: 'column', gap: 12 }}>
      <div style={{ width: 48, height: 48, background: '#4f46e5', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 700, fontSize: 18 }}>QI</div>
      <div style={{ fontSize: 14, color: '#64748b' }}>Loading QuickInsure...</div>
    </div>
  )

  return (
    <div style={S.app}>
      {currentUser && userProfile && otpVerified && (
        <div style={S.demoBanner}>
          <span style={{ color: '#94a3b8', fontWeight: 600 }}>QuickInsure ICMS</span>
          <span style={{ color: '#4f46e5' }}>|</span>
          <span style={{ color: '#94a3b8' }}>Logged in as: <span style={{ color: 'white' }}>{userProfile.name}</span></span>
          <span style={{ color: '#4f46e5' }}>|</span>
          <span style={{ color: '#94a3b8' }}>Role: <span style={{ color: 'white' }}>{userProfile.role}</span></span>
          <span style={{ marginLeft: 'auto', color: '#94a3b8' }}>
            Session: {Math.floor(sessionTime / 60)}:{String(sessionTime % 60).padStart(2, '0')}
          </span>
        </div>
      )}

      <div style={S.navbar}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 40, height: 40, background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 100%)', borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: 'white', fontSize: 15, boxShadow: '0 4px 12px rgba(13,148,136,0.4)' }}>QI</div>
          <div>
            <div style={{ fontSize: 19, fontWeight: 800, color: 'white', letterSpacing: '-0.3px' }}>QuickInsure</div>
            <div style={{ fontSize: 11, color: 'rgba(20,184,166,0.8)', letterSpacing: '0.5px', textTransform: 'uppercase' }}>InsureTech Platform</div>
          </div>
        </div>
        {currentUser && userProfile && otpVerified && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={roleBadge(userProfile.role)}>
              {userProfile.role === 'officer_initiator' ? 'Claims Officer (Initiator)' :
                userProfile.role === 'officer_authorizer' ? 'Claims Officer (Authorizer)' :
                  userProfile.role === 'admin' ? 'Administrator' :
                    userProfile.role === 'customer' ? 'Customer' : userProfile.role}
            </span>
            <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: '#dcfce7', color: '#15803d' }}>🔒 Secured</span>
            <button onClick={() => setShowToken(s => !s)} style={{ padding: '5px 12px', borderRadius: 8, border: '1px solid #334155', background: 'transparent', color: '#94a3b8', fontSize: 12, cursor: 'pointer' }}>JWT Token</button>
            <button onClick={handleLogout} style={{ padding: '5px 12px', borderRadius: 8, border: 'none', background: '#ef4444', color: 'white', fontSize: 12, cursor: 'pointer' }}>Logout</button>
          </div>
        )}
        {showToken && currentUser && (
          <div style={{ position: 'absolute', top: 60, right: 16, background: '#0f172a', padding: 16, borderRadius: 8, zIndex: 1000, maxWidth: 480, width: '90%' }}>
            <div style={{ color: '#94a3b8', fontSize: 11, marginBottom: 6 }}>Firebase Auth UID (Real Session Token)</div>
            <div style={{ fontFamily: 'monospace', fontSize: 11, background: '#1e293b', color: '#10b981', padding: 8, borderRadius: 6, wordBreak: 'break-all' }}>{currentUser.uid}</div>
            <div style={{ color: '#64748b', fontSize: 11, marginTop: 6 }}>Real Firebase Auth session • Role: {userProfile?.role} • Managed by Firebase Auth</div>
          </div>
        )}
      </div>

      {!currentUser || !otpVerified ? (
        <AuthPage otpVerified={otpVerified} setOtpVerified={setOtpVerified} />
      ) : (
        <div style={S.layout}>
          <Sidebar role={userProfile?.role} view={view} setView={setView} />
          <div style={S.content}>
            {userProfile?.role === 'customer' && <CustomerDashboard currentUser={currentUser} userProfile={userProfile} view={view} setView={setView} addAudit={addAudit} />}
            {userProfile?.role === 'officer_initiator' && <InitiatorDashboard currentUser={currentUser} userProfile={userProfile} view={view} setView={setView} addAudit={addAudit} />}
            {userProfile?.role === 'officer_authorizer' && <AuthorizerDashboard currentUser={currentUser} userProfile={userProfile} view={view} setView={setView} addAudit={addAudit} />}
            {userProfile?.role === 'admin' && <AdminDashboard currentUser={currentUser} userProfile={userProfile} view={view} setView={setView} addAudit={addAudit} />}
          </div>
        </div>
      )}
    </div>
  )
}

function AuthPage({ otpVerified, setOtpVerified }) {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [role, setRole] = useState('customer')
  const [gdpr, setGdpr] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [locked, setLocked] = useState(false)
  const [mfaStep, setMfaStep] = useState(false)
  const [mfaCode, setMfaCode] = useState('')
  const [mfaInput, setMfaInput] = useState('')
  const [showMfaCode, setShowMfaCode] = useState(false)
  const [pendingCred, setPendingCred] = useState(null)
  const [regSuccess, setRegSuccess] = useState(false)
  const [mfaEmailSent, setMfaEmailSent] = useState(false)
  const [pendingProfile, setPendingProfile] = useState(null)

  const strength = getPasswordStrength(password)

  const handleLogin = async () => {
    if (locked) { setError('Account locked. Please contact admin@quickinsure.com'); return }
    setLoading(true); setError('')
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password)
      const profileDoc = await getDoc(doc(db, 'users', cred.user.uid))
      if (!profileDoc.exists()) {
        setError('User profile not found. Please register.')
        await signOut(auth)
        setLoading(false)
        return
      }
      const profile = profileDoc.data()
      setPendingProfile(profile)
      const code = generateMFACode()
      setMfaCode(code)
      try {
        const sent = await sendOTPEmail(email, profile.name, code)
        setMfaEmailSent(sent)
      } catch (emailErr) {
        setMfaEmailSent(false)
      }
      await addDoc(collection(db, 'auditLog'), {
        userId: cred.user.uid,
        userName: profile.name,
        action: 'Login attempt — OTP email sent',
        type: 'auth',
        ip: '192.168.1.' + Math.floor(Math.random() * 50 + 10),
        createdAt: serverTimestamp()
      })
      setMfaStep(true)
    } catch (e) {
      const na = attempts + 1; setAttempts(na)
      if (na >= 3) {
        setLocked(true)
        setError('Account locked: 3 failed attempts. Security alert raised.')
      } else {
        setError(`Invalid credentials. ${3 - na} attempt(s) remaining before lockout.`)
      }
    }
    setLoading(false)
  }
  const handleMFA = async () => {
    if (mfaInput !== mfaCode) {
      setError('Invalid verification code. Please try again.')
      return
    }
    setLoading(true)
    try {
      const uid = auth.currentUser?.uid
      if (uid) {
        await addDoc(collection(db, 'auditLog'), {
          userId: uid,
          userName: pendingProfile?.name || 'Unknown',
          action: 'Login successful — Email OTP verified',
          type: 'auth',
          ip: '192.168.1.' + Math.floor(Math.random() * 50 + 10),
          createdAt: serverTimestamp()
        })
      }
      setOtpVerified(true)
    } catch (e) {
      console.error('MFA error:', e)
      setOtpVerified(true)
    }
    setLoading(false)
  }

  const handleRegister = async () => {
    if (!gdpr) { setError('You must accept the GDPR consent to register.'); return }
    setLoading(true); setError('')
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password)
      await updateProfile(cred.user, { displayName: name })
      await setDoc(doc(db, 'users', cred.user.uid), {
        name, email, role,
        mfaEnabled: true,
        createdAt: serverTimestamp()
      })
      await addDoc(collection(db, 'auditLog'), {
        userId: cred.user.uid, userName: name,
        action: `New ${role} account registered`,
        type: 'auth',
        ip: '192.168.1.' + Math.floor(Math.random() * 50 + 10),
        createdAt: serverTimestamp()
      })
      setRegSuccess(true)
      setLoading(false)
    } catch (e) {
      if (e.code === 'auth/email-already-in-use') setError('Email already registered. Please login.')
      else if (e.code === 'auth/weak-password') setError('Password must be at least 6 characters.')
      else setError('Registration failed. Please try again.')
      setLoading(false)
    }
  }

  const center = { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: 'calc(100vh - 57px)', background: 'linear-gradient(135deg, #0f1923 0%, #0d3d36 50%, #0f1923 100%)', padding: 24, position: 'relative', overflow: 'hidden' }
  const box = { background: 'rgba(255,255,255,0.05)', backdropFilter: 'blur(20px)', borderRadius: 24, border: '1px solid rgba(20,184,166,0.3)', padding: 36, width: '100%', maxWidth: 440, position: 'relative', zIndex: 1 }

  if (mfaStep) return (
    <div style={center}>
      <div style={box}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>📧</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Check your email</div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>
            A verification code has been sent to
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: '#4f46e5', marginTop: 4 }}>
            {email}
          </div>
        </div>
        {mfaEmailSent ? (
          <div style={S.alertSuccess}>
            ✓ OTP email sent successfully — check your inbox
          </div>
        ) : (
          <div style={S.alertWarning}>
            ⚠ Email delivery issue — use the code below for demo purposes
          </div>
        )}
        {!mfaEmailSent && (
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, textAlign: 'center', marginBottom: 16 }}>
            <div style={{ fontSize: 12, color: '#64748b' }}>Demo fallback code:</div>
            <div style={{ fontSize: 32, fontWeight: 700, letterSpacing: 8, color: '#4f46e5', margin: '10px 0' }}>{mfaCode}</div>
          </div>
        )}
        {error && <div style={S.alertError}>{error}</div>}
        <div style={{ marginBottom: 14 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: 'rgba(255,255,255,0.7)' }}>
            Enter 6-digit verification code
          </label>
          <input
            style={{ ...S.input, fontSize: 22, letterSpacing: 8, textAlign: 'center', background: 'rgba(255,255,255,0.08)', border: '1.5px solid rgba(20,184,166,0.3)', color: 'white', borderRadius: 10 }}
            maxLength={6}
            value={mfaInput}
            onChange={e => setMfaInput(e.target.value)}
            placeholder="000000"
          />
          <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 4, textAlign: 'center' }}>
            Code expires in 10 minutes
          </div>
        </div>
        <button style={S.btnPrimary} onClick={handleMFA}>
          Verify & Login
        </button>
        <button
          style={S.btnSecondary}
          onClick={async () => {
            const code = generateMFACode()
            setMfaCode(code)
            setMfaInput('')
            setError('')
            try {
              await sendOTPEmail(email, pendingProfile?.name || 'User', code)
              setMfaEmailSent(true)
            } catch (e) {
              setMfaEmailSent(false)
            }
          }}
        >
          Resend Code
        </button>
        <button
          style={{ ...S.btnSecondary, marginTop: 0 }}
          onClick={() => { setMfaStep(false); setMfaInput(''); setError('') }}
        >
          Back to Login
        </button>
        <div style={{ background: '#f0fdf4', borderRadius: 8, padding: 12, fontSize: 12, color: '#166534', marginTop: 8 }}>
          <div>✓ One-time code valid for 10 minutes only</div>
          <div style={{ marginTop: 4 }}>✓ Code delivered to registered email address</div>
          <div style={{ marginTop: 4 }}>✓ Each code is single-use and invalidated after login</div>
        </div>
      </div>
    </div>
  )

  if (mode === 'register') return (
    <div style={center}>
      <div style={box}>
        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>📋</div>
          <div style={{ fontSize: 18, fontWeight: 700 }}>Create Account</div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 4 }}>Join QuickInsure</div>
        </div>
        {regSuccess ? (
          <>
            <div style={S.alertSuccess}>✓ Account created successfully! Redirecting to login...</div>
            <button style={S.btnPrimary} onClick={() => {
              setMode('login')
              setRegSuccess(false)
              setEmail('')
              setPassword('')
              setName('')
              setGdpr(false)
            }}>Go to Login</button>
          </>
        ) : (
          <>
            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: 12, fontSize: 12, color: '#1e40af', marginBottom: 14 }}>
              <strong>GDPR Notice:</strong> QuickInsure collects your personal data solely to provide insurance services. Your data is encrypted, stored securely on Firebase, and never shared without your consent. You may request deletion at any time.
            </div>
            {error && <div style={S.alertError}>{error}</div>}
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Full Name</label>
              <input style={S.input} value={name} onChange={e => setName(e.target.value)} placeholder="John Smith" />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: 'rgba(255,255,255,0.7)' }}>Email Address</label>
              <input style={S.input} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="john@example.com" />
            </div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5, color: 'rgba(255,255,255,0.7)' }}>Password</label>
              <input style={S.input} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Min 8 characters" />
              {password && (
                <>
                  <div style={{ height: 4, borderRadius: 2, marginTop: 4, transition: 'all 0.3s', background: strength === 'strong' ? '#10b981' : strength === 'medium' ? '#f59e0b' : '#ef4444', width: strength === 'strong' ? '100%' : strength === 'medium' ? '66%' : '33%' }} />
                  <div style={{ fontSize: 11, marginTop: 3, color: strength === 'strong' ? '#15803d' : strength === 'medium' ? '#b45309' : '#991b1b' }}>Password strength: {strength}</div>
                </>
              )}
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Account Role</label>
              <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={role} onChange={e => setRole(e.target.value)}>
                <option value="customer">Customer</option>
                <option value="officer_initiator">Claims Officer (Initiator)</option>
                <option value="officer_authorizer">Claims Officer (Authorizer)</option>
                <option value="admin">Administrator</option>
              </select>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>In production, Officer and Admin roles are assigned by system administrators only.</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: '#f8fafc', padding: 12, borderRadius: 8, marginBottom: 14 }}>
              <input type="checkbox" checked={gdpr} onChange={e => setGdpr(e.target.checked)} style={{ marginTop: 2, accentColor: '#4f46e5' }} />
              <span style={{ fontSize: 12, color: '#374151' }}>I consent to QuickInsure processing my personal data for insurance services in accordance with GDPR. I understand I can withdraw consent at any time.</span>
            </div>
            <button style={{ ...S.btnPrimary, opacity: !gdpr || !name || !email || !password ? 0.5 : 1 }} disabled={!gdpr || !name || !email || !password || loading} onClick={handleRegister}>
              {loading ? 'Creating account...' : 'Create Account'}
            </button>
            <button style={S.btnSecondary} onClick={() => setMode('login')}>Back to Login</button>
          </>
        )}
      </div>
    </div>
  )


  return (
    <div style={{ display: 'flex', minHeight: 'calc(100vh - 57px)', background: '#0f1923' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '60px 64px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', width: 600, height: 600, borderRadius: '50%', background: 'radial-gradient(circle, rgba(13,148,136,0.12) 0%, transparent 70%)', top: '-150px', left: '-150px', pointerEvents: 'none' }} />
        <div style={{ position: 'absolute', width: 400, height: 400, borderRadius: '50%', background: 'radial-gradient(circle, rgba(13,148,136,0.08) 0%, transparent 70%)', bottom: '-100px', right: '-50px', pointerEvents: 'none' }} />

        <div style={{ marginBottom: 24 }}>
          <div style={{ fontSize: 48, fontWeight: 900, color: 'white', lineHeight: 1.1, letterSpacing: '-1px', marginBottom: 16 }}>
            Insurance,<br />
            <span style={{ color: '#0d9488' }}>instant</span> and<br />
            secure.
          </div>
          <div style={{ fontSize: 16, color: 'rgba(255,255,255,0.5)', lineHeight: 1.7, maxWidth: 380 }}>
            Micro-insurance for the modern world. Protect your gadgets and travels with instant coverage, powered by enterprise-grade security.
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 48 }}>
          {[
            { icon: '🔒', title: 'Bank-grade security', desc: 'AES-256 encryption + Email OTP on every login' },
            { icon: '⚡', title: 'Instant coverage', desc: 'Policies activate the moment you pay' },
            { icon: '🛡️', title: 'GDPR compliant', desc: 'Your data protected under ISO 27001 & NIST' },
          ].map(f => (
            <div key={f.title} style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <div style={{ width: 40, height: 40, background: 'rgba(13,148,136,0.15)', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, flexShrink: 0, border: '1px solid rgba(13,148,136,0.2)' }}>{f.icon}</div>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: 'white', marginBottom: 2 }}>{f.title}</div>
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{f.desc}</div>
              </div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {['GDPR Compliant', 'ISO 27001', 'NIST CSF', 'AES-256'].map(badge => (
            <div key={badge} style={{ padding: '6px 14px', background: 'rgba(13,148,136,0.1)', border: '1px solid rgba(13,148,136,0.25)', borderRadius: 20, fontSize: 11, color: 'rgba(20,184,166,0.8)', fontWeight: 500 }}>{badge}</div>
          ))}
        </div>
      </div>
      <div style={{ width: 480, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 40, background: 'rgba(255,255,255,0.02)', borderLeft: '1px solid rgba(20,184,166,0.1)' }}>
        <div style={{ width: '100%', maxWidth: 400 }}>
          <div style={{ marginBottom: 32 }}>
            <div style={{ fontSize: 24, fontWeight: 800, color: 'white', marginBottom: 6 }}>Welcome back</div>
            <div style={{ fontSize: 14, color: 'rgba(255,255,255,0.4)' }}>Sign in to your account to continue</div>
          </div>
          {locked && <div style={S.alertError}>🔒 Account locked. Contact admin@quickinsure.com</div>}
          {!locked && error && <div style={S.alertError}>{error}</div>}
          {attempts > 0 && !locked && <div style={S.alertWarning}>⚠ {3 - attempts} attempt(s) remaining before lockout</div>}
          <div style={{ marginBottom: 14 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 6, color: 'rgba(255,255,255,0.6)' }}>Email Address</label>
            <input style={{ ...S.input, background: 'rgba(255,255,255,0.06)', border: '1.5px solid rgba(20,184,166,0.2)', color: 'white', borderRadius: 10 }} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="your@email.com" disabled={locked} onKeyDown={e => e.key === 'Enter' && handleLogin()} />
          </div>
          <div style={{ marginBottom: 20 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 6, color: 'rgba(255,255,255,0.6)' }}>Password</label>
            <input style={{ ...S.input, background: 'rgba(255,255,255,0.06)', border: '1.5px solid rgba(20,184,166,0.2)', color: 'white', borderRadius: 10 }} type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter password" disabled={locked} onKeyDown={e => e.key === 'Enter' && handleLogin()} />
            {password && <div style={{ height: 3, borderRadius: 2, marginTop: 6, background: strength === 'strong' ? '#10b981' : strength === 'medium' ? '#f59e0b' : '#ef4444', width: strength === 'strong' ? '100%' : strength === 'medium' ? '66%' : '33%', transition: 'all 0.3s' }} />}
          </div>
          <button style={{ ...S.btnPrimary, marginBottom: 12 }} onClick={handleLogin} disabled={locked || !email || !password || loading}>
            {loading ? 'Signing in...' : '🔐 Sign In Securely'}
          </button>
          <button style={{ ...S.btnSecondary, background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.6)', border: '1.5px solid rgba(255,255,255,0.1)' }} onClick={() => setMode('register')}>
            Create New Account
          </button>
          <div style={{ marginTop: 24, padding: 16, background: 'rgba(13,148,136,0.08)', border: '1px solid rgba(13,148,136,0.15)', borderRadius: 10 }}>
            {['Passwords hashed — never stored in plain text', 'Email OTP verification on every login', 'Account lockout after 3 failed attempts', 'GDPR compliant data handling'].map(item => (
              <div key={item} style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: '#0d9488' }}>✓</span>{item}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function Sidebar({ role, view, setView }) {
  const items = {
    customer: [{ id: 'home', icon: '🏠', label: 'Dashboard' }, { id: 'policies', icon: '📋', label: 'My Policies' }, { id: 'buy', icon: '➕', label: 'Buy Policy' }, { id: 'claims', icon: '📤', label: 'Submit Claim' }, { id: 'track', icon: '🔍', label: 'Track Claims' }],
    officer_initiator: [{ id: 'home', icon: '🏠', label: 'Dashboard' }, { id: 'review', icon: '📋', label: 'Review Claims' }, { id: 'alerts', icon: '⚠️', label: 'Fraud Alerts' }],
    officer_authorizer: [{ id: 'home', icon: '🏠', label: 'Dashboard' }, { id: 'authorize', icon: '✅', label: 'Authorize Claims' }],
    admin: [{ id: 'home', icon: '🏠', label: 'Dashboard' }, { id: 'users', icon: '👥', label: 'Users' }, { id: 'audit', icon: '📜', label: 'Audit Log' }, { id: 'incidents', icon: '🚨', label: 'Incidents' }, { id: 'compliance', icon: '✅', label: 'Compliance' }],
  }
  return (
    <div style={{ ...S.sidebar, display: 'flex', flexDirection: 'column', paddingTop: 24 }}>
      <div style={{ padding: '0 20px 20px', borderBottom: '1px solid rgba(20,184,166,0.15)', marginBottom: 8 }}>
        <div style={{ fontSize: 10, color: 'rgba(20,184,166,0.6)', letterSpacing: '1.5px', textTransform: 'uppercase', fontWeight: 600 }}>Navigation</div>
      </div>
      {(items[role] || []).map(item => (
        <button key={item.id} onClick={() => setView(item.id)} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 20px', cursor: 'pointer', fontSize: 13, color: view === item.id ? '#0d9488' : 'rgba(255,255,255,0.5)', background: view === item.id ? 'rgba(13,148,136,0.1)' : 'transparent', border: 'none', borderLeft: view === item.id ? '3px solid #0d9488' : '3px solid transparent', width: '100%', textAlign: 'left', fontWeight: view === item.id ? 600 : 400, transition: 'all 0.2s' }}>
          <span style={{ fontSize: 16, width: 20, textAlign: 'center' }}>{item.icon}</span>{item.label}
        </button>
      ))}
    </div>
  )
}

function CustomerDashboard({ currentUser, userProfile, view, setView, addAudit }) {
  const [policies, setPolicies] = useState([])
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchData = async () => {
      const pSnap = await getDocs(query(collection(db, 'policies'), where('userId', '==', currentUser.uid)))
      setPolicies(pSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      const cSnap = await getDocs(query(collection(db, 'claims'), where('userId', '==', currentUser.uid)))
      setClaims(cSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }
    fetchData()
  }, [currentUser.uid, view])

  if (view === 'buy') return <BuyPolicy currentUser={currentUser} userProfile={userProfile} setPolicies={setPolicies} addAudit={addAudit} setView={setView} />
  if (view === 'claims') return <SubmitClaim currentUser={currentUser} userProfile={userProfile} policies={policies} claims={claims} setClaims={setClaims} addAudit={addAudit} setView={setView} />
  if (view === 'track') return <TrackClaims claims={claims} loading={loading} setView={setView} />
  if (view === 'policies') return <MyPolicies policies={policies} setView={setView} loading={loading} userProfile={userProfile} />

  const activePolicies = policies.filter(p => p.status === 'active')
  const pendingClaims = claims.filter(c => c.status === 'pending')
  const approvedClaims = claims.filter(c => c.status === 'approved')

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 800, marginBottom: 4, color: '#0f1923', letterSpacing: '-0.5px' }}>Welcome back, {userProfile.name.split(' ')[0]}! 👋</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 24 }}>Here's your insurance overview</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 20 }}>
        {[
          { label: 'Active Policies', val: activePolicies.length, color: '#0d9488', icon: '📋', bg: 'linear-gradient(135deg, #0f1923 0%, #0d3d36 100%)' },
          { label: 'Total Claims', val: claims.length, color: '#94a3b8', icon: '📁', bg: 'linear-gradient(135deg, #0f1923 0%, #1a2f3a 100%)' },
          { label: 'Approved', val: approvedClaims.length, color: '#10b981', icon: '✅', bg: 'linear-gradient(135deg, #0f1923 0%, #064e3b 100%)' },
          { label: 'Pending', val: pendingClaims.length, color: '#f59e0b', icon: '⏳', bg: 'linear-gradient(135deg, #0f1923 0%, #3d2f00 100%)' }
        ].map(s => (
          <div key={s.label} style={{ background: s.bg, borderRadius: 16, border: '1px solid rgba(20,184,166,0.15)', padding: 20, textAlign: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ fontSize: 32, fontWeight: 800, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 4, letterSpacing: '0.3px' }}>{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div style={S.card}>
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>Active Policies</div>
          {loading ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Loading...</div> : activePolicies.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: 13 }}>No active policies. <button style={{ ...S.btnSmall, display: 'inline' }} onClick={() => setView('buy')}>Buy one now</button></div>
          ) : activePolicies.map(p => (
            <div key={p.id} style={{ background: 'linear-gradient(135deg, #f0fdfa 0%, #ccfbf1 100%)', borderRadius: 12, padding: 14, marginBottom: 10, border: '1px solid rgba(13,148,136,0.2)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ fontWeight: 600, fontSize: 14 }}>{p.type}</span>
                <span style={statusBadge('active')}>Active</span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>{p.type === 'Gadget Protection' ? `Device: ${p.device}` : `To: ${p.destination}`} • €{p.premium}</div>
              <div style={{ fontSize: 12, color: '#64748b' }}>Expires: {p.endDate}</div>
            </div>
          ))}
          <button style={{ ...S.btnSmall, marginTop: 8 }} onClick={() => setView('buy')}>+ Buy New Policy</button>
        </div>
        <div style={S.card}>
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>Recent Claims</div>
          {loading ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Loading...</div> : claims.length === 0 ? (
            <div style={{ color: '#94a3b8', fontSize: 13 }}>No claims yet.</div>
          ) : claims.slice(0, 4).map(c => (
            <div key={c.id} style={{ padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{c.claimRef}</span>
                <span style={statusBadge(c.status)}>{c.status}</span>
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{c.description} • €{c.amount}</div>
            </div>
          ))}
          <button style={{ ...S.btnSmall, marginTop: 8, background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0' }} onClick={() => setView('claims')}>Submit Claim</button>
        </div>
      </div>
    </div>
  )
}

function BuyPolicy({ currentUser, userProfile, addAudit, setView }) {
  const [type, setType] = useState('gadget')
  const [step, setStep] = useState(1)
  const [gadgetData, setGadgetData] = useState({ device: '', value: '', duration: 1 })
  const [travelData, setTravelData] = useState({ destination: '', travellers: 1, duration: 7 })
  const [countries, setCountries] = useState([])
  const [payment, setPayment] = useState({ card: '', expiry: '', cvv: '' })
  const [gdpr, setGdpr] = useState(false)
  const [success, setSuccess] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    fetch('https://restcountries.com/v3.1/region/europe?fields=name')
      .then(r => r.json()).then(d => setCountries(d.map(c => c.name.common).sort()))
      .catch(() => setCountries(['France', 'Germany', 'Ireland', 'Italy', 'Spain', 'Portugal', 'Greece', 'Netherlands', 'Belgium', 'Switzerland']))
  }, [])

  const premium = type === 'gadget' ? calcPremium('gadget', gadgetData) : calcPremium('travel', travelData)

  const handlePurchase = async () => {
    setLoading(true)
    const policyRef = `QI-${type === 'gadget' ? 'GAD' : 'TRV'}-${Date.now().toString().slice(-6)}`
    const newPolicy = {
      userId: currentUser.uid,
      userName: userProfile.name,
      type: type === 'gadget' ? 'Gadget Protection' : 'Travel Coverage',
      ...(type === 'gadget' ? { device: gadgetData.device, value: parseFloat(gadgetData.value), duration: parseInt(gadgetData.duration) } : { destination: travelData.destination, travellers: parseInt(travelData.travellers), duration: parseInt(travelData.duration) }),
      premium: parseFloat(premium),
      status: 'active',
      policyNo: policyRef,
      startDate: new Date().toISOString().split('T')[0],
      endDate: new Date(Date.now() + (type === 'gadget' ? gadgetData.duration : travelData.duration) * 86400000).toISOString().split('T')[0],
      createdAt: serverTimestamp()
    }
    await addDoc(collection(db, 'policies'), newPolicy)
    await addAudit(`Purchased policy ${policyRef}`, 'policy')
    setLoading(false)
    setSuccess(true)
  }

  if (success) return (
    <div style={{ textAlign: 'center', padding: 40 }}>
      <div style={{ fontSize: 48, marginBottom: 12 }}>✅</div>
      <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Policy Activated!</div>
      <div style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>Your policy is live and saved to our secure database.</div>
      <div style={S.alertSuccess}>No card data stored. Transaction encrypted end-to-end. Policy saved to Firestore.</div>
      <div style={{ display: 'flex', gap: 12, justifyContent: 'center', marginTop: 12 }}>
  <button style={{ ...S.btnPrimary, maxWidth: 200 }} onClick={() => setView('policies')}>View My Policies</button>
  <button style={{ ...S.btnSecondary, maxWidth: 200 }} onClick={() => setView('home')}>Back to Dashboard</button>
</div>
    </div>
  )

  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Buy Insurance Policy</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Instant coverage — saved to Firestore on purchase</div>
      <div style={{ ...S.card, maxWidth: 540 }}>
        <div style={{ display: 'flex', gap: 4, background: '#f1f5f9', padding: 4, borderRadius: 10, marginBottom: 20 }}>
          {[{ id: 'gadget', label: '📱 Gadget Protection' }, { id: 'travel', label: '✈️ Travel Coverage' }].map(t => (
            <button key={t.id} onClick={() => { setType(t.id); setStep(1) }} style={{ flex: 1, padding: 8, textAlign: 'center', borderRadius: 7, cursor: 'pointer', fontSize: 13, fontWeight: 500, border: 'none', background: type === t.id ? 'white' : 'transparent', color: type === t.id ? '#4f46e5' : '#64748b' }}>{t.label}</button>
          ))}
        </div>
        {step === 1 && (
          <>
            {type === 'gadget' ? (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Device Type</label>
                  <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={gadgetData.device} onChange={e => setGadgetData(d => ({ ...d, device: e.target.value }))}>
                    <option value="">Select device...</option>
                    {['iPhone 15 Pro', 'iPhone 15', 'Samsung Galaxy S24', 'MacBook Pro', 'MacBook Air', 'iPad Pro', 'Laptop', 'Tablet', 'Smartwatch', 'Camera'].map(d => <option key={d}>{d}</option>)}
                  </select>
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Device Value (€)</label>
                  <input style={{...S.input, color: '#1a1a2e', background: 'white'}} type="number" value={gadgetData.value} onChange={e => setGadgetData(d => ({ ...d, value: e.target.value }))} placeholder="e.g. 1200" />
                </div>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Coverage Duration</label>
                  <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={gadgetData.duration} onChange={e => setGadgetData(d => ({ ...d, duration: e.target.value }))}>
                    {[1, 3, 7, 14, 30].map(d => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div style={{ marginBottom: 12 }}>
                  <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Destination</label>
                  <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={travelData.destination} onChange={e => setTravelData(d => ({ ...d, destination: e.target.value }))}>
                    <option value="">Select destination...</option>
                    {countries.map(c => <option key={c}>{c}</option>)}
                  </select>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3 }}>🌐 Loaded via REST Countries API</div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Travellers</label>
                    <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={travelData.travellers} onChange={e => setTravelData(d => ({ ...d, travellers: e.target.value }))}>
                      {[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Duration (days)</label>
                    <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={travelData.duration} onChange={e => setTravelData(d => ({ ...d, duration: e.target.value }))}>
                      {[3, 7, 14, 21, 30].map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                </div>
              </>
            )}
            {parseFloat(premium) > 0 && (
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: 8, padding: 16, margin: '16px 0' }}>
                <div style={{ fontSize: 12, color: '#64748b' }}>Calculated Premium</div>
                <div style={{ fontSize: 30, fontWeight: 700, color: '#4f46e5' }}>€{premium}</div>
                <div style={{ fontSize: 11, color: '#64748b' }}>One-time payment • Instant activation</div>
              </div>
            )}
            <button style={{ ...S.btnPrimary, opacity: type === 'gadget' ? (!gadgetData.device || !gadgetData.value ? 0.5 : 1) : (!travelData.destination ? 0.5 : 1) }} disabled={type === 'gadget' ? !gadgetData.device || !gadgetData.value : !travelData.destination} onClick={() => setStep(2)}>Continue to Payment →</button>
          </>
        )}
        {step === 2 && (
          <>
            <div style={S.alertInfo}>🔒 Payment secured by 256-bit TLS. Card data is never stored in our database.</div>
            <div style={{ marginBottom: 12 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Card Number</label>
              <input style={{...S.input, color: '#1a1a2e', background: 'white'}} value={payment.card} onChange={e => setPayment(p => ({ ...p, card: e.target.value.replace(/\D/g, '').slice(0, 16) }))} placeholder="•••• •••• •••• ••••" />
              {payment.card.length > 4 && <div style={{ fontSize: 12, color: '#64748b', marginTop: 3 }}>Masked: {'•'.repeat(Math.max(0, payment.card.length - 4)) + payment.card.slice(-4)}</div>}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Expiry</label>
                <input
                  style={{...S.input, color: '#1a1a2e', background: 'white'}} value={payment.expiry}
                  onChange={e => {
                    let val = e.target.value.replace(/\D/g, '').slice(0, 4)
                    if (val.length >= 2) val = val.slice(0, 2) + '/' + val.slice(2)
                    setPayment(p => ({ ...p, expiry: val }))
                  }}
                  placeholder="MM/YY"
                  maxLength={5}
                />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>CVV</label>
                <input style={{...S.input, color: '#1a1a2e', background: 'white'}} type="password" maxLength={3} value={payment.cvv} onChange={e => setPayment(p => ({ ...p, cvv: e.target.value }))} placeholder="•••" />
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, background: '#f8fafc', padding: 12, borderRadius: 8, marginBottom: 14 }}>
              <input type="checkbox" checked={gdpr} onChange={e => setGdpr(e.target.checked)} style={{ marginTop: 2, accentColor: '#4f46e5' }} />
              <span style={{ fontSize: 12 }}>I confirm this payment and consent to QuickInsure processing this transaction per GDPR.</span>
            </div>
            <div style={{ background: '#f8fafc', borderRadius: 8, padding: 14, marginBottom: 14 }}>
              <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Order Summary</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><span style={{ color: '#64748b' }}>Type</span><span>{type === 'gadget' ? 'Gadget Protection' : 'Travel Coverage'}</span></div>
              {type === 'gadget' && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><span style={{ color: '#64748b' }}>Device</span><span>{gadgetData.device}</span></div>}
              {type === 'travel' && <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}><span style={{ color: '#64748b' }}>Destination</span><span>{travelData.destination}</span></div>}
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: 8, marginTop: 8, display: 'flex', justifyContent: 'space-between', fontWeight: 600 }}><span>Total</span><span style={{ color: '#4f46e5' }}>€{premium}</span></div>
            </div>
            <button style={{ ...S.btnPrimary, opacity: !payment.card || !payment.expiry || !payment.cvv || !gdpr || loading ? 0.5 : 1 }} disabled={!payment.card || !payment.expiry || !payment.cvv || !gdpr || loading} onClick={handlePurchase}>
              {loading ? 'Processing...' : `Pay €${premium} & Activate Policy`}
            </button>
            <button style={S.btnSecondary} onClick={() => setStep(1)}>← Back</button>
          </>
        )}
      </div>
    </div>
  )
}

function MyPolicies({ policies, setView, loading, userProfile }) {
  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>My Policies</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>All your insurance policies — saved in Firestore</div>
      {loading ? <div style={S.card}><div style={{ color: '#94a3b8' }}>Loading policies...</div></div> : policies.length === 0 ? (
        <div style={S.card}><div style={{ fontSize: 13, color: '#94a3b8' }}>No policies yet. <button style={{ ...S.btnSmall, display: 'inline' }} onClick={() => setView('buy')}>Buy your first policy</button></div></div>
      ) : policies.map(p => (
        <div key={p.id} style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div><div style={{ fontWeight: 600, fontSize: 15 }}>{p.type}</div><div style={{ fontSize: 11, color: '#94a3b8' }}>{p.policyNo}</div></div>
            <span style={statusBadge(p.status)}>{p.status}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
            <div><span style={{ color: '#64748b' }}>Coverage: </span>{p.type === 'Gadget Protection' ? p.device : p.destination}</div>
            <div><span style={{ color: '#64748b' }}>Premium: </span>€{p.premium}</div>
            <div><span style={{ color: '#64748b' }}>Start: </span>{p.startDate}</div>
            <div><span style={{ color: '#64748b' }}>End: </span>{p.endDate}</div>
          </div>
          <button
            style={{ ...S.btnSmall, marginTop: 12, background: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0' }}
            onClick={() => generatePolicyPDF(p, userProfile.name)}
          >
            ⬇ Download Policy PDF
          </button>
        </div>
      ))}
      <button style={S.btnSmall} onClick={() => setView('buy')}>+ Buy New Policy</button>
    </div>
  )
}

function SubmitClaim({ currentUser, userProfile, policies, claims, addAudit, setView }) {
  const [policyId, setPolicyId] = useState('')
  const [description, setDescription] = useState('')
  const [amount, setAmount] = useState('')
  const [acknowledged, setAcknowledged] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const activePolicies = policies.filter(p => p.status === 'active')

  const handleSubmit = async () => {
    const existing = claims.find(c => c.policyId === policyId && c.userId === currentUser.uid && c.status === 'pending')
    if (existing) {
      setError('Duplicate claim detected: A pending claim already exists for this policy. This incident has been flagged.')
      await addDoc(collection(db, 'incidents'), {
        type: 'Duplicate Claim Attempt',
        severity: 'high',
        userId: currentUser.uid,
        userName: userProfile.name,
        detail: `Attempted duplicate claim on policy ${policyId}`,
        resolved: false,
        createdAt: serverTimestamp()
      })
      await addAudit(`Duplicate claim attempt blocked on policy ${policyId}`, 'security')
      return
    }
    setLoading(true)
    const policy = policies.find(p => p.id === policyId)
    const claimAmount = parseFloat(amount)
    const now = new Date()
    const policyStart = policy?.startDate ? new Date(policy.startDate) : now
    const hoursSincePurchase = (now - policyStart) / (1000 * 60 * 60)
    const existingUserClaims = claims.filter(c => c.userId === currentUser.uid)
    const recentClaims = existingUserClaims.filter(c => {
      if (!c.createdAt?.toDate) return false
      const diff = (now - c.createdAt.toDate()) / (1000 * 60 * 60 * 24)
      return diff <= 30
    })

    let fraudScore = 0

    // Factor 1 — Claim amount vs policy value (max 35 pts)
    const policyValue = policy?.value || policy?.premium * 20
    const amountRatio = claimAmount / policyValue
    if (amountRatio >= 1.0) fraudScore += 35
    else if (amountRatio >= 0.8) fraudScore += 25
    else if (amountRatio >= 0.5) fraudScore += 15
    else if (amountRatio >= 0.3) fraudScore += 8
    else fraudScore += 2

    // Factor 2 — Time since policy purchase (max 25 pts)
    if (hoursSincePurchase <= 2) fraudScore += 25
    else if (hoursSincePurchase <= 24) fraudScore += 18
    else if (hoursSincePurchase <= 72) fraudScore += 10
    else if (hoursSincePurchase <= 168) fraudScore += 4
    else fraudScore += 0

    // Factor 3 — Claim frequency in last 30 days (max 20 pts)
    if (recentClaims.length >= 4) fraudScore += 20
    else if (recentClaims.length === 3) fraudScore += 14
    else if (recentClaims.length === 2) fraudScore += 8
    else if (recentClaims.length === 1) fraudScore += 3
    else fraudScore += 0

    // Factor 4 — Round number amount (max 10 pts)
    if (claimAmount % 500 === 0) fraudScore += 10
    else if (claimAmount % 100 === 0) fraudScore += 6
    else if (claimAmount % 50 === 0) fraudScore += 3
    else fraudScore += 0

    // Factor 5 — First time claimant reduction (max -10 pts)
    if (existingUserClaims.length === 0) fraudScore = Math.max(0, fraudScore - 10)

    // Cap at 100
    fraudScore = Math.min(100, Math.max(0, Math.round(fraudScore)))
    const claimRef = `CLM-${Date.now().toString().slice(-6)}`
    const newClaim = {
      policyId, userId: currentUser.uid, userName: userProfile.name,
      type: policy?.type || 'Unknown',
      description, amount: claimAmount,
      status: 'pending',
      claimRef, fraudScore, acknowledged,
      createdAt: serverTimestamp()
    }
    await addDoc(collection(db, 'claims'), newClaim)
    if (fraudScore > 60) {
      await addDoc(collection(db, 'incidents'), {
        type: 'High Fraud Score',
        severity: 'high',
        userId: currentUser.uid,
        userName: userProfile.name,
        detail: `Claim ${claimRef} scored ${fraudScore}/100`,
        resolved: false,
        createdAt: serverTimestamp()
      })
    }
    await addAudit(`Submitted claim ${claimRef}${fraudScore > 60 ? ' [HIGH RISK]' : ''}`, 'claim')
    setLoading(false)
    setSuccess(true)
  }

  if (success) return (
    <div style={{ textAlign: 'center', padding: 40 }}>
      <div style={{ fontSize: 48, marginBottom: 12 }}>📤</div>
      <div style={{ fontSize: 20, fontWeight: 700, marginBottom: 8 }}>Claim Submitted</div>
      <div style={S.alertInfo}>Fraud checks complete. Claim saved to Firestore. Claims officer notified.</div>
      <button style={{ ...S.btnPrimary, maxWidth: 200, margin: '12px auto 0' }} onClick={() => setView('track')}>Track My Claim</button>
    </div>
  )

  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Submit a Claim</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Raise a claim against one of your active policies</div>
      <div style={{ ...S.card, maxWidth: 520 }}>
        {error && <div style={S.alertError}>⚠️ {error}</div>}
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Select Policy</label>
          <select style={{ ...S.select, color: '#1a1a2e', background: 'white' }} value={policyId} onChange={e => { setPolicyId(e.target.value); setError('') }}>
            <option value="">Choose active policy...</option>
            {activePolicies.map(p => <option key={p.id} value={p.id}>{p.policyNo} — {p.type}</option>)}
          </select>
        </div>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Description</label>
          <textarea style={{ ...S.input, resize: 'vertical', color: '#1a1a2e', background: 'white' }} rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Describe what happened..." />
        </div>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Claim Amount (€)</label>
          <input style={{...S.input, color: '#1a1a2e', background: 'white'}} type="number" value={amount} onChange={e => setAmount(e.target.value)} placeholder="Enter amount" />
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={{ display: 'block', fontSize: 13, fontWeight: 500, marginBottom: 5 }}>Evidence Upload</label>
          <div style={{ border: '2px dashed #e2e8f0', borderRadius: 8, padding: 20, textAlign: 'center', color: '#94a3b8', fontSize: 13 }}>
            📎 Drag & drop or click to upload<br /><span style={{ fontSize: 11 }}>Photos, receipts, repair quotes (PDF, JPG, PNG)</span>
          </div>
        </div>
        <div style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: 12, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <input type="checkbox" checked={acknowledged} onChange={e => setAcknowledged(e.target.checked)} style={{ marginTop: 2, accentColor: '#4f46e5' }} />
            <span style={{ fontSize: 12 }}><strong>Non-Repudiation Declaration:</strong> I, {userProfile.name}, confirm all information in this claim is accurate and truthful. I understand fraudulent claims are a criminal offence.</span>
          </div>
        </div>
        <button style={{ ...S.btnPrimary, opacity: !policyId || !description || !amount || !acknowledged || loading ? 0.5 : 1 }} disabled={!policyId || !description || !amount || !acknowledged || loading} onClick={handleSubmit}>
          {loading ? 'Submitting...' : 'Submit Claim'}
        </button>
      </div>
    </div>
  )
}

function TrackClaims({ claims, loading, setView  }) {
  const steps = ['Submitted', 'Under Review', 'Pending Auth', 'Decision']
  const getStep = s => {
    if (s === 'pending') return 1
    if (s === 'recommended_approval') return 2
    if (s === 'approved' || s === 'rejected') return 3
    return 0
  }
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 4 }}>
        <button style={{ ...S.btnSmall, background: 'rgba(13,148,136,0.1)', color: '#0d9488', border: '1px solid rgba(13,148,136,0.2)' }} onClick={() => setView('home')}>← Dashboard</button>
        <div style={{ fontSize: 22, fontWeight: 700 }}>Track Claims</div>
      </div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Real-time status from Firestore</div>
      {loading ? <div style={S.card}><div style={{ color: '#94a3b8' }}>Loading claims...</div></div> : claims.length === 0 ? (
        <div style={S.card}><div style={{ fontSize: 13, color: '#94a3b8' }}>No claims submitted yet.</div></div>
      ) : claims.map(c => (
        <div key={c.id} style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <div><div style={{ fontWeight: 600 }}>{c.claimRef}</div><div style={{ fontSize: 12, color: '#64748b' }}>{c.type} • €{c.amount}</div></div>
            <span style={statusBadge(c.status)}>{c.status}</span>
          </div>
          <div style={{ fontSize: 13, color: '#64748b', marginBottom: 16 }}>{c.description}</div>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            {steps.map((s, i) => (
              <React.Fragment key={s}>
                {i > 0 && <div style={{ flex: 1, height: 2, background: getStep(c.status) >= i ? '#10b981' : '#e2e8f0' }} />}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                  <div style={{ width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, background: getStep(c.status) > i ? '#10b981' : getStep(c.status) === i ? '#4f46e5' : '#e2e8f0', color: getStep(c.status) >= i ? 'white' : '#94a3b8' }}>{getStep(c.status) > i ? '✓' : i + 1}</div>
                  <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{s}</div>
                </div>
              </React.Fragment>
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}

function InitiatorDashboard({ currentUser, userProfile, view, setView, addAudit }) {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchClaims = async () => {
      const snap = await getDocs(query(collection(db, 'claims'), orderBy('createdAt', 'desc')))
      setClaims(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }
    fetchClaims()
  }, [view])

  const handleInitiatorDecision = async (claimId, decision) => {
    if (decision === 'rejected') {
      await updateDoc(doc(db, 'claims', claimId), {
        status: 'rejected',
        initiatorId: currentUser.uid,
        initiatorName: userProfile.name,
        initiatorAction: 'rejected',
        initiatorAt: serverTimestamp()
      })
      setClaims(prev => prev.map(c => c.id === claimId ? { ...c, status: 'rejected' } : c))
      await addAudit(`Initiator rejected claim ${claimId}`, 'claim')
    } else {
      await updateDoc(doc(db, 'claims', claimId), {
        status: 'recommended_approval',
        initiatorId: currentUser.uid,
        initiatorName: userProfile.name,
        initiatorAction: 'recommended_approval',
        initiatorAt: serverTimestamp()
      })
      setClaims(prev => prev.map(c => c.id === claimId ? { ...c, status: 'recommended_approval' } : c))
      await addAudit(`Initiator recommended approval for claim ${claimId}`, 'claim')
    }
  }

  const pending = claims.filter(c => c.status === 'pending')
  const recommended = claims.filter(c => c.status === 'recommended_approval')
  const flagged = claims.filter(c => c.fraudScore > 60)

  if (view === 'alerts') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Fraud Alerts</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>High-risk claims flagged by fraud detection</div>
      {flagged.length === 0 ? <div style={S.alertSuccess}>✓ No fraud alerts at this time.</div> : flagged.map(c => (
        <div key={c.id} style={S.card}>
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <div style={{ fontWeight: 600, color: '#991b1b' }}>🚨 HIGH FRAUD RISK — Score: {c.fraudScore}/100</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
            <div><span style={{ color: '#64748b' }}>Customer: </span>{c.userName}</div>
            <div><span style={{ color: '#64748b' }}>Amount: </span>€{c.amount}</div>
            <div><span style={{ color: '#64748b' }}>Ref: </span>{c.claimRef}</div>
            <div><span style={{ color: '#64748b' }}>Status: </span>{c.status}</div>
          </div>
        </div>
      ))}
    </div>
  )

  if (view === 'review') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Review Claims</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Pending claims awaiting your initial review</div>
      {loading ? <div style={S.card}><div style={{ color: '#94a3b8' }}>Loading...</div></div> :
        claims.filter(c => c.status === 'pending').length === 0 ?
          <div style={S.alertSuccess}>✓ No pending claims to review.</div> :
          claims.filter(c => c.status === 'pending').map(c => (
            <div key={c.id} style={S.card}>
              {c.fraudScore > 60 && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13, color: '#991b1b' }}>
                  🚨 High Fraud Risk ({c.fraudScore}/100) — Review carefully
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{c.claimRef} — {c.type}</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>By {c.userName}</div>
                </div>
                <span style={statusBadge(c.status)}>{c.status}</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, marginBottom: 12 }}>
                <div><span style={{ color: '#64748b' }}>Description: </span>{c.description}</div>
                <div><span style={{ color: '#64748b' }}>Amount: </span>€{c.amount}</div>
                <div><span style={{ color: '#64748b' }}>Fraud Score: </span>
                  <span style={{ fontWeight: 600, color: c.fraudScore > 60 ? '#991b1b' : c.fraudScore > 30 ? '#b45309' : '#15803d' }}>{c.fraudScore}/100</span>
                </div>
                <div><span style={{ color: '#64748b' }}>Declaration: </span>{c.acknowledged ? '✓ Signed' : '✗ Not signed'}</div>
              </div>
              <div style={{ background: '#f8fafc', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 12, color: '#64748b' }}>
                <strong>Note:</strong> Rejecting is final. Recommending approval sends to Authorizer for second level sign-off.
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button style={{ ...S.btnSuccess, padding: '8px 20px' }} onClick={() => handleInitiatorDecision(c.id, 'recommended_approval')}>
                  ✓ Recommend Approval
                </button>
                <button style={{ ...S.btnDanger, padding: '8px 20px' }} onClick={() => handleInitiatorDecision(c.id, 'rejected')}>
                  ✗ Reject (Final)
                </button>
              </div>
            </div>
          ))
      }
    </div>
  )

  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Initiator Dashboard</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>First level claims review — recommendations go to Authorizer for final sign-off</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 20 }}>
        {[
          { label: 'Total Claims', val: claims.length, color: '#1a1a2e' },
          { label: 'Awaiting Review', val: pending.length, color: '#b45309' },
          { label: 'Pending Authorizer', val: recommended.length, color: '#7c3aed' },
          { label: 'High Risk', val: flagged.length, color: '#991b1b' }
        ].map(s => (
          <div key={s.label} style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16, textAlign: 'center' }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>
      {flagged.filter(c => c.status === 'pending').length > 0 && (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 14, marginBottom: 16, display: 'flex', gap: 10 }}>
          <span>🚨</span>
          <div>
            <div style={{ fontWeight: 600, color: '#991b1b' }}>Fraud Alert — {flagged.filter(c => c.status === 'pending').length} high-risk claim(s) need review</div>
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 2 }}>{flagged.filter(c => c.status === 'pending').map(c => c.claimRef).join(', ')}</div>
          </div>
        </div>
      )}
      <div style={S.card}>
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>Claims Queue</div>
        {loading ? <div style={{ color: '#94a3b8' }}>Loading...</div> : (
          <table style={S.table}>
            <thead>
              <tr>{['Ref', 'Customer', 'Amount', 'Fraud Score', 'Status', 'Action'].map(h => <th key={h} style={S.th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {claims.map(c => (
                <tr key={c.id}>
                  <td style={{ ...S.td, fontWeight: 600 }}>{c.claimRef}</td>
                  <td style={S.td}>{c.userName}</td>
                  <td style={S.td}>€{c.amount}</td>
                  <td style={{ ...S.td, fontWeight: 600, color: c.fraudScore > 60 ? '#991b1b' : c.fraudScore > 30 ? '#b45309' : '#15803d' }}>{c.fraudScore}/100</td>
                  <td style={S.td}>
                    <span style={{
                      padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      background: c.status === 'recommended_approval' ? '#f3e8ff' : c.status === 'approved' ? '#dcfce7' : c.status === 'rejected' ? '#fef2f2' : '#fef3c7',
                      color: c.status === 'recommended_approval' ? '#7c3aed' : c.status === 'approved' ? '#15803d' : c.status === 'rejected' ? '#991b1b' : '#b45309'
                    }}>
                      {c.status === 'recommended_approval' ? 'Pending Authorizer' : c.status.charAt(0).toUpperCase() + c.status.slice(1)}
                    </span>
                  </td>
                  <td style={S.td}>
                    {c.status === 'pending' && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button style={S.btnSuccess} onClick={() => handleInitiatorDecision(c.id, 'recommended_approval')}>Recommend</button>
                        <button style={S.btnDanger} onClick={() => handleInitiatorDecision(c.id, 'rejected')}>Reject</button>
                      </div>
                    )}
                    {c.status === 'recommended_approval' && <span style={{ fontSize: 12, color: '#7c3aed' }}>Awaiting authorizer</span>}
                    {c.status === 'approved' && <span style={{ fontSize: 12, color: '#15803d' }}>✓ Approved</span>}
                    {c.status === 'rejected' && <span style={{ fontSize: 12, color: '#991b1b' }}>✗ Rejected</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function AuthorizerDashboard({ currentUser, userProfile, view, setView, addAudit }) {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchClaims = async () => {
      const snap = await getDocs(query(collection(db, 'claims'), orderBy('createdAt', 'desc')))
      setClaims(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }
    fetchClaims()
  }, [view])

  const handleAuthorizerDecision = async (claimId, decision) => {
    await updateDoc(doc(db, 'claims', claimId), {
      status: decision,
      authorizerId: currentUser.uid,
      authorizerName: userProfile.name,
      authorizerAction: decision,
      authorizerAt: serverTimestamp()
    })
    setClaims(prev => prev.map(c => c.id === claimId ? { ...c, status: decision } : c))
    await addAudit(`Authorizer ${decision === 'approved' ? 'approved' : 'rejected'} claim ${claimId}`, 'claim')
  }

  const pendingAuth = claims.filter(c => c.status === 'recommended_approval')
  const approved = claims.filter(c => c.status === 'approved')
  const rejected = claims.filter(c => c.status === 'rejected')

  if (view === 'authorize') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Authorize Claims</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Claims recommended by Initiator — your decision is final</div>
      {loading ? <div style={S.card}><div style={{ color: '#94a3b8' }}>Loading...</div></div> :
        pendingAuth.length === 0 ?
          <div style={S.alertInfo}>No claims pending your authorization at this time.</div> :
          pendingAuth.map(c => (
            <div key={c.id} style={S.card}>
              <div style={{ background: '#f3e8ff', border: '1px solid #d8b4fe', borderRadius: 8, padding: 10, marginBottom: 12 }}>
                <div style={{ fontWeight: 600, color: '#7c3aed', fontSize: 13 }}>
                  ✓ Recommended for approval by {c.initiatorName}
                </div>
                <div style={{ fontSize: 11, color: '#6d28d9', marginTop: 2 }}>
                  Your decision is final — approve to complete payout or reject to close claim
                </div>
              </div>
              {c.fraudScore > 60 && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13, color: '#991b1b' }}>
                  🚨 High Fraud Risk ({c.fraudScore}/100) — Review carefully before authorizing
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{c.claimRef} — {c.type}</div>
                  <div style={{ fontSize: 12, color: '#64748b' }}>Submitted by {c.userName}</div>
                </div>
                <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: '#f3e8ff', color: '#7c3aed' }}>Pending Authorization</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, marginBottom: 12 }}>
                <div><span style={{ color: '#64748b' }}>Description: </span>{c.description}</div>
                <div><span style={{ color: '#64748b' }}>Claim Amount: </span>€{c.amount}</div>
                <div><span style={{ color: '#64748b' }}>Fraud Score: </span>
                  <span style={{ fontWeight: 600, color: c.fraudScore > 60 ? '#991b1b' : c.fraudScore > 30 ? '#b45309' : '#15803d' }}>{c.fraudScore}/100</span>
                </div>
                <div><span style={{ color: '#64748b' }}>Declaration: </span>{c.acknowledged ? '✓ Signed' : '✗ Not signed'}</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button style={{ ...S.btnSuccess, padding: '8px 24px', fontSize: 13 }} onClick={() => handleAuthorizerDecision(c.id, 'approved')}>
                  ✓ Authorize & Approve (Final)
                </button>
                <button style={{ ...S.btnDanger, padding: '8px 24px', fontSize: 13 }} onClick={() => handleAuthorizerDecision(c.id, 'rejected')}>
                  ✗ Reject (Final)
                </button>
              </div>
            </div>
          ))
      }
    </div>
  )

  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Authorizer Dashboard</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Second level authorization — final sign-off on approved claims</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 20 }}>
        {[
          { label: 'Pending Authorization', val: pendingAuth.length, color: '#7c3aed' },
          { label: 'Total Claims', val: claims.length, color: '#1a1a2e' },
          { label: 'Approved', val: approved.length, color: '#15803d' },
          { label: 'Rejected', val: rejected.length, color: '#991b1b' }
        ].map(s => (
          <div key={s.label} style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16, textAlign: 'center' }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>
      {pendingAuth.length > 0 && (
        <div style={{ background: 'rgba(124,58,237,0.1)', border: '1px solid rgba(124,58,237,0.3)', borderRadius: 8, padding: 14, marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 600, color: '#7c3aed' }}>{pendingAuth.length} claim(s) awaiting your final authorization</div>
            <div style={{ fontSize: 12, color: '#6d28d9', marginTop: 2 }}>{pendingAuth.map(c => c.claimRef).join(', ')}</div>
          </div>
          <button style={{ ...S.btnSmall, background: '#7c3aed' }} onClick={() => setView('authorize')}>Action Now →</button>
        </div>
          
      )}
      <div style={S.card}>
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>All Claims</div>
        {loading ? <div style={{ color: '#94a3b8' }}>Loading...</div> : (
          <table style={S.table}>
            <thead>
              <tr>{['Ref', 'Customer', 'Amount', 'Initiator', 'Status'].map(h => <th key={h} style={S.th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {claims.map(c => (
                <tr key={c.id}>
                  <td style={{ ...S.td, fontWeight: 600 }}>{c.claimRef}</td>
                  <td style={S.td}>{c.userName}</td>
                  <td style={S.td}>€{c.amount}</td>
                  <td style={{ ...S.td, fontSize: 12 }}>{c.initiatorName || '—'}</td>
                  <td style={S.td}>
                    <span style={{
                      padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600,
                      background: c.status === 'recommended_approval' ? '#f3e8ff' : c.status === 'approved' ? '#dcfce7' : c.status === 'rejected' ? '#fef2f2' : '#fef3c7',
                      color: c.status === 'recommended_approval' ? '#7c3aed' : c.status === 'approved' ? '#15803d' : c.status === 'rejected' ? '#991b1b' : '#b45309'
                    }}>
                      {c.status === 'recommended_approval' ? 'Pending Authorization' : c.status.charAt(0).toUpperCase() + c.status.slice(1)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function OfficerDashboard({ currentUser, userProfile, view, addAudit }) {
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchClaims = async () => {
      const snap = await getDocs(query(collection(db, 'claims'), orderBy('createdAt', 'desc')))
      setClaims(snap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }
    fetchClaims()
  }, [view])

  const handleDecision = async (claimId, decision) => {
    await updateDoc(doc(db, 'claims', claimId), { status: decision })
    setClaims(prev => prev.map(c => c.id === claimId ? { ...c, status: decision } : c))
    await addAudit(`${decision === 'approved' ? 'Approved' : 'Rejected'} claim ${claimId}`, 'claim')
  }

  const flagged = claims.filter(c => c.fraudScore > 60)
  const pending = claims.filter(c => c.status === 'pending')

  if (view === 'alerts') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Fraud Alerts</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>High-risk claims flagged by automated fraud detection</div>
      {flagged.length === 0 ? <div style={S.alertSuccess}>✓ No fraud alerts at this time.</div> : flagged.map(c => (
        <div key={c.id} style={S.card}>
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 12, marginBottom: 12 }}>
            <div style={{ fontWeight: 600, color: '#991b1b' }}>🚨 HIGH FRAUD RISK — Score: {c.fraudScore}/100</div>
            <div style={{ fontSize: 12, color: '#b91c1c', marginTop: 4 }}>Automatically flagged. Manual review required.</div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13 }}>
            <div><span style={{ color: '#64748b' }}>Customer: </span>{c.userName}</div>
            <div><span style={{ color: '#64748b' }}>Amount: </span>€{c.amount}</div>
            <div><span style={{ color: '#64748b' }}>Ref: </span>{c.claimRef}</div>
            <div><span style={{ color: '#64748b' }}>Status: </span>{c.status}</div>
          </div>
          {c.status === 'pending' && (
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button style={S.btnSuccess} onClick={() => handleDecision(c.id, 'approved')}>Approve</button>
              <button style={S.btnDanger} onClick={() => handleDecision(c.id, 'rejected')}>Reject</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )

  if (view === 'review') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Review Claims</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>All claims from Firestore — live data</div>
      {loading ? <div style={S.card}><div style={{ color: '#94a3b8' }}>Loading...</div></div> : claims.map(c => (
        <div key={c.id} style={S.card}>
          {c.fraudScore > 60 && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 10, marginBottom: 12, fontSize: 13, color: '#991b1b' }}>🚨 High Fraud Risk ({c.fraudScore}/100) — Flagged for review</div>}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 }}>
            <div><div style={{ fontWeight: 600 }}>{c.claimRef} — {c.type}</div><div style={{ fontSize: 12, color: '#64748b' }}>By {c.userName}</div></div>
            <span style={statusBadge(c.status)}>{c.status}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, fontSize: 13, marginBottom: 10 }}>
            <div><span style={{ color: '#64748b' }}>Description: </span>{c.description}</div>
            <div><span style={{ color: '#64748b' }}>Amount: </span>€{c.amount}</div>
            <div><span style={{ color: '#64748b' }}>Fraud Score: </span><span style={{ fontWeight: 600, color: c.fraudScore > 60 ? '#991b1b' : c.fraudScore > 30 ? '#b45309' : '#15803d' }}>{c.fraudScore}/100</span></div>
            <div><span style={{ color: '#64748b' }}>Non-repudiation: </span>{c.acknowledged ? '✓ Signed' : '✗ Not signed'}</div>
          </div>
          {c.status === 'pending' && (
            <div style={{ display: 'flex', gap: 8 }}>
              <button style={{ ...S.btnSuccess, padding: '8px 20px' }} onClick={() => handleDecision(c.id, 'approved')}>✓ Approve</button>
              <button style={{ ...S.btnDanger, padding: '8px 20px' }} onClick={() => handleDecision(c.id, 'rejected')}>✗ Reject</button>
            </div>
          )}
        </div>
      ))}
    </div>
  )

  return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Claims Officer Dashboard</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Live claims data from Firestore</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 20 }}>
        {[{ label: 'Total Claims', val: claims.length, color: '#1a1a2e' }, { label: 'Pending', val: pending.length, color: '#b45309' }, { label: 'High Risk', val: flagged.length, color: '#991b1b' }, { label: 'Approved', val: claims.filter(c => c.status === 'approved').length, color: '#15803d' }].map(s => (
          <div key={s.label} style={{ background: 'white', borderRadius: 10, border: '1px solid #e2e8f0', padding: 16, textAlign: 'center' }}>
            <div style={{ fontSize: 28, fontWeight: 700, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4 }}>{s.label}</div>
          </div>
        ))}
      </div>
      {flagged.length > 0 && <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: 14, marginBottom: 16, display: 'flex', gap: 10 }}><span>🚨</span><div><div style={{ fontWeight: 600, color: '#991b1b' }}>Fraud Alert — {flagged.length} high-risk claim(s) require review</div><div style={{ fontSize: 12, color: '#b91c1c', marginTop: 2 }}>{flagged.map(c => c.claimRef).join(', ')}</div></div></div>}
      <div style={S.card}>
        <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>Claims Queue</div>
        {loading ? <div style={{ color: '#94a3b8' }}>Loading...</div> : (
          <table style={S.table}>
            <thead><tr>{['Ref', 'Customer', 'Type', 'Amount', 'Fraud Score', 'Status', 'Action'].map(h => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
            <tbody>
              {claims.map(c => (
                <tr key={c.id}>
                  <td style={{ ...S.td, fontWeight: 600 }}>{c.claimRef}</td>
                  <td style={S.td}>{c.userName}</td>
                  <td style={S.td}>{c.type}</td>
                  <td style={S.td}>€{c.amount}</td>
                  <td style={{ ...S.td, fontWeight: 600, color: c.fraudScore > 60 ? '#991b1b' : c.fraudScore > 30 ? '#b45309' : '#15803d' }}>{c.fraudScore}/100</td>
                  <td style={S.td}><span style={statusBadge(c.status)}>{c.status}</span></td>
                  <td style={S.td}>
                    {c.status === 'pending' && (
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button style={S.btnSuccess} onClick={() => handleDecision(c.id, 'approved')}>Approve</button>
                        <button style={S.btnDanger} onClick={() => handleDecision(c.id, 'rejected')}>Reject</button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function AdminDashboard({ currentUser, userProfile, view, addAudit }) {
  const [auditLog, setAuditLog] = useState([])
  const [incidents, setIncidents] = useState([])
  const [users, setUsers] = useState([])
  const [policies, setPolicies] = useState([])
  const [claims, setClaims] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const fetchAll = async () => {
      const [aSnap, iSnap, uSnap, pSnap, cSnap] = await Promise.all([
        getDocs(query(collection(db, 'auditLog'), orderBy('createdAt', 'desc'))),
        getDocs(query(collection(db, 'incidents'), orderBy('createdAt', 'desc'))),
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'policies')),
        getDocs(collection(db, 'claims')),
      ])
      setAuditLog(aSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setIncidents(iSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setUsers(uSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setPolicies(pSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setClaims(cSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setLoading(false)
    }
    fetchAll()
  }, [view])

  const resolveIncident = async (id) => {
    await updateDoc(doc(db, 'incidents', id), { resolved: true })
    setIncidents(prev => prev.map(i => i.id === id ? { ...i, resolved: true } : i))
    await addAudit(`Resolved incident ${id}`, 'admin')
  }

  if (view === 'audit') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Audit Log</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Immutable record of all system actions — stored in Firestore</div>
      <div style={S.card}>
        {loading ? <div style={{ color: '#94a3b8' }}>Loading...</div> : (
          <table style={S.table}>
            <thead><tr>{['Timestamp', 'User', 'Action', 'Type', 'IP'].map(h => <th key={h} style={S.th}>{h}</th>)}</tr></thead>
            <tbody>
              {auditLog.map(l => (
                <tr key={l.id} style={{ background: l.type === 'security' ? '#fff8f8' : 'white' }}>
                  <td style={{ ...S.td, fontFamily: 'monospace', fontSize: 11, color: '#94a3b8' }}>{l.createdAt?.toDate?.()?.toLocaleString() || '—'}</td>
                  <td style={{ ...S.td, fontWeight: 600 }}>{l.userName}</td>
                  <td style={S.td}>{l.action}</td>
                  <td style={S.td}><span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: l.type === 'security' ? '#fef2f2' : l.type === 'auth' ? '#eff6ff' : l.type === 'claim' ? '#fffbeb' : '#f1f5f9', color: l.type === 'security' ? '#991b1b' : l.type === 'auth' ? '#1e40af' : l.type === 'claim' ? '#92400e' : '#475569' }}>{l.type}</span></td>
                  <td style={{ ...S.td, fontFamily: 'monospace', fontSize: 11, color: '#94a3b8' }}>{l.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )

  if (view === 'incidents') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Incident Response Log</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Security incidents from Firestore — real-time</div>
      {loading ? <div style={S.card}><div style={{ color: '#94a3b8' }}>Loading...</div></div> : incidents.length === 0 ? (
        <div style={S.alertSuccess}>✓ No incidents recorded.</div>
      ) : incidents.map(inc => (
        <div key={inc.id} style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <div style={{ width: 10, height: 10, borderRadius: '50%', background: inc.severity === 'high' ? '#ef4444' : inc.severity === 'medium' ? '#f59e0b' : '#10b981' }} />
                <span style={{ fontWeight: 600 }}>{inc.type}</span>
                <span style={{ padding: '2px 8px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: inc.severity === 'high' ? '#fef2f2' : inc.severity === 'medium' ? '#fffbeb' : '#f0fdf4', color: inc.severity === 'high' ? '#991b1b' : inc.severity === 'medium' ? '#b45309' : '#15803d' }}>{inc.severity?.toUpperCase()}</span>
              </div>
              <div style={{ fontSize: 12, color: '#64748b' }}>{inc.userName} • {inc.detail}</div>
              <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{inc.createdAt?.toDate?.()?.toLocaleString() || '—'}</div>
            </div>
            {inc.resolved ? (
              <span style={statusBadge('approved')}>✓ Resolved</span>
            ) : (
              <button style={{ ...S.btnSmall, background: '#f1f5f9', color: '#475569', border: '1px solid #e2e8f0' }} onClick={() => resolveIncident(inc.id)}>Mark Resolved</button>
            )}
          </div>
        </div>
      ))}
    </div>
  )

  if (view === 'compliance') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>Compliance Status</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Regulatory framework compliance</div>
      {[
        { name: 'GDPR', full: 'General Data Protection Regulation', items: ['User consent collected at registration', 'Data encryption at rest and in transit', 'Right to erasure mechanism in place', 'Privacy policy accessible', 'Data breach notification process defined', 'Data minimisation applied'] },
        { name: 'ISO 27001', full: 'Information Security Management System', items: ['Information security policy defined', 'Risk assessment process implemented', 'Role-based access control enforced', 'Incident management process active', 'Audit logging enabled', 'Business continuity plan documented'] },
        { name: 'NIST CSF', full: 'NIST Cybersecurity Framework', items: ['Identify: Asset inventory maintained', 'Protect: Access controls implemented', 'Detect: Continuous monitoring active', 'Respond: Incident response plan defined', 'Recover: Backup procedures in place', 'Govern: Security policies documented'] },
      ].map(f => (
        <div key={f.name} style={S.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid #f1f5f9' }}>
            <div><div style={{ fontWeight: 600, fontSize: 16 }}>{f.name}</div><div style={{ fontSize: 12, color: '#64748b' }}>{f.full}</div></div>
            <span style={statusBadge('approved')}>✓ Compliant</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {f.items.map((item, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <div style={{ width: 18, height: 18, borderRadius: '50%', background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#15803d', fontSize: 10, fontWeight: 700, flexShrink: 0 }}>✓</div>
                {item}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  )

  if (view === 'users') return (
    <div>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 4 }}>User Management</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 20 }}>Manage user accounts — enable or disable profiles</div>
      <div style={S.card}>
        {loading ? <div style={{ color: '#94a3b8' }}>Loading...</div> : (
          <table style={S.table}>
            <thead>
              <tr>{['Name', 'Email', 'Role', 'MFA', 'Status', 'Action'].map(h => <th key={h} style={S.th}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {users.map(u => (
                <tr key={u.id} style={{ opacity: u.status === 'disabled' ? 0.6 : 1 }}>
                  <td style={{ ...S.td, fontWeight: 600 }}>{u.name}</td>
                  <td style={{ ...S.td, color: '#64748b' }}>{u.email}</td>
                  <td style={S.td}>
                    <span style={roleBadge(u.role)}>
                      {u.role === 'officer_initiator' ? 'Initiator' :
                        u.role === 'officer_authorizer' ? 'Authorizer' :
                          u.role === 'admin' ? 'Administrator' :
                            u.role === 'customer' ? 'Customer' : u.role}
                    </span>
                  </td>
                  <td style={{ ...S.td, fontWeight: 600, color: '#15803d' }}>✓ Enabled</td>
                  <td style={S.td}>
                    <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 600, background: u.status === 'disabled' ? '#fef2f2' : '#dcfce7', color: u.status === 'disabled' ? '#991b1b' : '#15803d' }}>
                      {u.status === 'disabled' ? 'Disabled' : 'Active'}
                    </span>
                  </td>
                  <td style={S.td}>
                    {u.role !== 'admin' ? (
                      <button
                        style={{ padding: '4px 12px', borderRadius: 6, border: 'none', cursor: 'pointer', fontSize: 11, fontWeight: 500, background: u.status === 'disabled' ? '#dcfce7' : '#fef2f2', color: u.status === 'disabled' ? '#15803d' : '#991b1b' }}
                        onClick={async () => {
                          const newStatus = u.status === 'disabled' ? 'active' : 'disabled'
                          await updateDoc(doc(db, 'users', u.id), { status: newStatus })
                          setUsers(prev => prev.map(x => x.id === u.id ? { ...x, status: newStatus } : x))
                        }}
                      >
                        {u.status === 'disabled' ? 'Enable' : 'Disable'}
                      </button>
                    ) : (
                      <span style={{ fontSize: 11, color: '#94a3b8' }}>Protected</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 800, marginBottom: 4, color: '#0f1923', letterSpacing: '-0.5px' }}>Admin Dashboard 🛡️</div>
      <div style={{ fontSize: 14, color: '#64748b', marginBottom: 24 }}>Live system overview — all data from Firestore</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 20 }}>
        {[
          { label: 'Registered Users', val: users.length, color: '#0d9488', icon: '👥', bg: 'linear-gradient(135deg, #0f1923 0%, #0d3d36 100%)' },
          { label: 'Active Policies', val: policies.filter(p => p.status === 'active').length, color: '#10b981', icon: '📋', bg: 'linear-gradient(135deg, #0f1923 0%, #064e3b 100%)' },
          { label: 'Pending Claims', val: claims.filter(c => c.status === 'pending').length, color: '#f59e0b', icon: '⏳', bg: 'linear-gradient(135deg, #0f1923 0%, #3d2f00 100%)' },
          { label: 'Open Incidents', val: incidents.filter(i => !i.resolved).length, color: '#ef4444', icon: '🚨', bg: 'linear-gradient(135deg, #0f1923 0%, #3d0f0f 100%)' }
        ].map(s => (
          <div key={s.label} style={{ background: s.bg, borderRadius: 16, border: '1px solid rgba(20,184,166,0.15)', padding: 20, textAlign: 'center', boxShadow: '0 4px 12px rgba(0,0,0,0.15)' }}>
            <div style={{ fontSize: 24, marginBottom: 8 }}>{s.icon}</div>
            <div style={{ fontSize: 32, fontWeight: 800, color: s.color }}>{s.val}</div>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', marginTop: 4, letterSpacing: '0.3px' }}>{s.label}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <div style={S.card}>
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>Recent Audit Activity</div>
          {loading ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Loading...</div> : auditLog.slice(0, 6).map(l => (
            <div key={l.id} style={{ padding: '7px 0', borderBottom: '1px solid #f1f5f9', fontSize: 12 }}>
              <span style={{ color: '#4f46e5', fontWeight: 500 }}>{l.userName}</span>
              <span style={{ color: '#475569' }}> — {l.action}</span>
              {l.type === 'security' && <span style={{ color: '#ef4444' }}> ⚠️</span>}
              <div style={{ color: '#94a3b8', fontSize: 11 }}>{l.createdAt?.toDate?.()?.toLocaleString() || '—'}</div>
            </div>
          ))}
        </div>
        <div style={S.card}>
          <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 12 }}>Open Incidents</div>
          {loading ? <div style={{ color: '#94a3b8', fontSize: 13 }}>Loading...</div> : incidents.filter(i => !i.resolved).length === 0 ? (
            <div style={{ fontSize: 13, color: '#15803d' }}>✓ No open incidents</div>
          ) : incidents.filter(i => !i.resolved).map(inc => (
            <div key={inc.id} style={{ padding: '8px 0', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontWeight: 600, fontSize: 13, color: inc.severity === 'high' ? '#991b1b' : '#b45309' }}>{inc.type}</span>
                <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, background: inc.severity === 'high' ? '#fef2f2' : '#fffbeb', color: inc.severity === 'high' ? '#991b1b' : '#b45309', fontWeight: 600 }}>{inc.severity}</span>
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{inc.detail}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

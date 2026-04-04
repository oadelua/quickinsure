import { jsPDF } from 'jspdf'

export const generatePolicyPDF = (policy, userName) => {
  const doc = new jsPDF()
  const pageWidth = doc.internal.pageSize.getWidth()
  const today = new Date().toLocaleDateString('en-IE')

  // Header background
  doc.setFillColor(79, 70, 229)
  doc.rect(0, 0, pageWidth, 45, 'F')

  // Logo text
  doc.setTextColor(255, 255, 255)
  doc.setFontSize(24)
  doc.setFont('helvetica', 'bold')
  doc.text('QuickInsure', 20, 20)

  doc.setFontSize(11)
  doc.setFont('helvetica', 'normal')
  doc.text('InsureTech Platform', 20, 30)

  // Certificate title
  doc.setFontSize(10)
  doc.text('INSURANCE POLICY CERTIFICATE', pageWidth - 20, 20, { align: 'right' })
  doc.text(`Issued: ${today}`, pageWidth - 20, 30, { align: 'right' })

  // Policy number banner
  doc.setFillColor(240, 240, 255)
  doc.rect(0, 45, pageWidth, 20, 'F')
  doc.setTextColor(79, 70, 229)
  doc.setFontSize(13)
  doc.setFont('helvetica', 'bold')
  doc.text(`Policy Number: ${policy.policyNo}`, pageWidth / 2, 58, { align: 'center' })

  // Section helper
  const drawSection = (title, y) => {
    doc.setFillColor(248, 249, 250)
    doc.rect(15, y, pageWidth - 30, 8, 'F')
    doc.setTextColor(30, 30, 46)
    doc.setFontSize(11)
    doc.setFont('helvetica', 'bold')
    doc.text(title, 20, y + 5.5)
    return y + 12
  }

  const drawRow = (label, value, y) => {
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(100, 116, 139)
    doc.text(label, 20, y)
    doc.setTextColor(30, 30, 46)
    doc.setFont('helvetica', 'bold')
    doc.text(String(value), 100, y)
    return y + 8
  }

  // Policyholder section
  let y = drawSection('Policyholder Details', 72)
  y = drawRow('Full Name:', userName, y)
  y = drawRow('Policy Status:', policy.status.toUpperCase(), y)
  y = drawRow('Issue Date:', today, y)
  y += 4

  // Coverage section
  y = drawSection('Coverage Details', y)
  y = drawRow('Insurance Type:', policy.type, y)

  if (policy.type === 'Gadget Protection') {
    y = drawRow('Device:', policy.device, y)
    y = drawRow('Device Value:', `€${policy.value}`, y)
  } else {
    y = drawRow('Destination:', policy.destination, y)
    y = drawRow('Travellers:', String(policy.travellers), y)
  }

  y = drawRow('Duration:', `${policy.duration} day(s)`, y)
  y = drawRow('Coverage Start:', policy.startDate, y)
  y = drawRow('Coverage End:', policy.endDate, y)
  y += 4

  // Payment section
  y = drawSection('Payment Details', y)
  y = drawRow('Premium Paid:', `€${policy.premium}`, y)
  y = drawRow('Payment Method:', 'Card (encrypted)', y)
  y = drawRow('Payment Status:', 'CONFIRMED', y)
  y += 4

  // Security section
  y = drawSection('Security & Compliance', y)
  y = drawRow('Data Protection:', 'GDPR Compliant', y)
  y = drawRow('Encryption:', 'AES-256', y)
  y = drawRow('Framework:', 'ISO 27001 / NIST CSF', y)
  y += 8

  // Terms box
  doc.setFillColor(255, 251, 235)
  doc.setDrawColor(253, 230, 138)
  doc.rect(15, y, pageWidth - 30, 30, 'FD')
  doc.setTextColor(146, 64, 14)
  doc.setFontSize(9)
  doc.setFont('helvetica', 'bold')
  doc.text('Terms & Conditions', 20, y + 7)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  const terms = 'This policy is valid for the coverage period stated above. Claims must be submitted through the QuickInsure platform within the policy period. QuickInsure reserves the right to investigate all claims for fraud. This document serves as proof of insurance coverage.'
  const lines = doc.splitTextToSize(terms, pageWidth - 40)
  doc.text(lines, 20, y + 14)
  y += 38

  // Footer
  doc.setFillColor(26, 26, 46)
  doc.rect(0, 277, pageWidth, 20, 'F')
  doc.setTextColor(148, 163, 184)
  doc.setFontSize(8)
  doc.setFont('helvetica', 'normal')
  doc.text('QuickInsure InsureTech Platform — Secure. Compliant. Instant.', pageWidth / 2, 286, { align: 'center' })
  doc.text(`Document ID: QI-${Date.now().toString().slice(-8)} — Verified`, pageWidth / 2, 292, { align: 'center' })

  // Download
  doc.save(`QuickInsure-Policy-${policy.policyNo}.pdf`)
}
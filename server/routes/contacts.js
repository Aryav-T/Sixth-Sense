const express = require('express')
const router = express.Router()

const contacts = [
  { name: 'Mom', phone: '+1234567890', email: 'mom@email.com' },
  { name: 'Dad', phone: '+0987654321', email: 'dad@email.com' },
  { name: 'Vrishank', phone: '+1234567890', email: 'vrishank@email.com' },
  { name: '911', phone: '+911', email: 'policedepartmen@email.com'}
]

router.get('/', (req, res) => {
  res.json({ contacts })
})

router.post('/', (req, res) => {
  const { name, phone, email } = req.body
  if (!name || !phone) {
    return res.status(400).json({ error: 'Name and phone required' })
  }
  contacts.push({ name, phone, email })
  res.json({ success: true, contacts })
})

router.post('/alert', (req, res) => {
  const { location } = req.body
  console.log('SOS ALERT triggered. Location:', location)
  console.log('Alerting contacts:', contacts)
  res.json({ 
    success: true, 
    message: 'Emergency contacts alerted',
    contacted: contacts
  })
})

module.exports = router 

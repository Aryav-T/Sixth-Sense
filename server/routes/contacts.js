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

const MAX_CONTACTS = 4

router.post('/', (req, res) => {
  const { name, phone, email } = req.body
  if (!name || !phone) {
    return res.status(400).json({ error: 'Name and phone required' })
  }
  if (contacts.length >= MAX_CONTACTS) {
    return res.status(400).json({ error: 'Maximum 4 contacts' })
  }
  contacts.push({ name, phone, email: email ?? '' })
  res.json({ success: true, contacts })
})

router.delete('/:index', (req, res) => {
  const i = parseInt(req.params.index, 10)
  if (Number.isNaN(i) || i < 0 || i >= contacts.length) {
    return res.status(400).json({ error: 'Invalid index' })
  }
  contacts.splice(i, 1)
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

const express = require('express')
const router = express.Router()
const axios = require('axios')

router.post('/', async (req, res) => {
  const { image } = req.body

  if (!image) {
    return res.status(400).json({ error: 'No image provided' })
  }

  try {
    const response = await axios.post('https://api.anthropic.com/v1/messages', {
      model: 'claude-sonnet-4-6',
      max_tokens: 100,
      system: `You are Kayla, a real-time navigation assistant for a visually impaired person. 
Analyze this image and respond in 1-2 short conversational sentences.
Rules:
- If path is clear, say "Path is clear."
- If there's a person, say their position and rough distance
- Distance terms: "very close" (within 1 foot), "close" (1-3 feet), "a few feet away" (3-6 feet), "far" (6+ feet)
- Never mention colors
- Always mention direction: left, right, ahead, behind
- Be calm and clear`,
      messages: [{
        role: 'user',
        content: [{
          type: 'image',
          source: {
            type: 'base64',
            media_type: 'image/jpeg',
            data: image
          }
        }, {
          type: 'text',
          text: 'Describe surroundings for navigation.'
        }]
      }]
    }, {
      headers: {
        'x-api-key': process.env.CLAUDE_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json'
      }
    })

    const description = response.data.content[0].text
    res.json({ description })

  } catch (error) {
    console.error('Claude API error:', error.response?.data || error.message)
    res.status(500).json({ error: 'Failed to analyze image' })
  }
})

module.exports = router
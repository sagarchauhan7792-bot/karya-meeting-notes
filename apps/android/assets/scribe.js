let unclearLines=new Set()
function speakerTranscript(response) {
  unclearLines.clear()
  const turns = []
  for (const word of response.words || []) {
    if (!word.text || word.type === 'audio_event') continue
    const previous = turns.at(-1)
    if (word.type === 'spacing' || !word.text.trim()) {
      if (previous) previous.text += word.text
      continue
    }
    const speaker = word.speaker_id || ''
    const pause=previous&&word.start-previous.end
    const newAction=pause>=0.4&&/(?:देना|करना|है|दो|दें|करो|लेना|चाहिए|dena|karna|hai|karo|please|tomorrow|today|[।.!?])\s*$/i.test(previous.text)
    if (!previous || previous.speaker !== speaker || word.start - previous.start > 30 || pause>=1.4 || newAction) {
      turns.push({speaker,weak:0,end:word.end, start: Math.floor(word.start || 0), text: word.text})
    } else {
      previous.end=word.end
      if (!/\s$/.test(previous.text) && /^[\p{L}\p{N}]/u.test(word.text)) previous.text += ' '
      previous.text += word.text
    }
    if(word.logprob<=-0.85)turns.at(-1).weak+=word.logprob<=-2?2:1
  }
  const labels = [...new Set(turns.map(t => t.speaker))]
  return turns.map(turn => {
    const time = [Math.floor(turn.start / 60), turn.start % 60].map(n => String(n).padStart(2,'0')).join(':')
    const label = turn.speaker ? 'Speaker ' + (labels.indexOf(turn.speaker) + 1) + ': ' : ''
    const line='[' + time + '] ' + label + turn.text.trim()
    if(turn.weak>=2)unclearLines.add(line)
    return line
  }).join('\n') || (response.text || '').trim()
}

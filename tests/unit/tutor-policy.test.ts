import { describe, expect, it } from 'vitest'
import { pickStrategy } from '@/lib/tutor-policy'

describe('換教法', () => {
  it('沒有紀錄時：有前置缺口先補前置，沒有就圖解', () => {
    expect(pickStrategy({ used: ['standard'], prefs: [], hasPrereq: true })).toBe('prereq')
    expect(pickStrategy({ used: ['standard'], prefs: [], hasPrereq: false })).toBe('visual')
  })
  it('依這位學生的聽懂率', () => {
    expect(pickStrategy({ used: ['standard'], prefs: [{ strategy: 'rephrase', tries: 4, wins: 4 }, { strategy: 'visual', tries: 4, wins: 0 }], hasPrereq: false })).toBe('rephrase')
  })
  it('同一堂用過的先不用；全用過就換一個不是剛剛的', () => {
    expect(pickStrategy({ used: ['standard', 'visual'], prefs: [], hasPrereq: false })).toBe('rephrase')
    expect(pickStrategy({ used: ['standard', 'visual', 'rephrase'], prefs: [], hasPrereq: false })).toBe('visual')
  })
  it('打字發問先換個說法', () => {
    expect(pickStrategy({ used: ['standard'], prefs: [], hasPrereq: false, asked: true })).toBe('rephrase')
  })
})

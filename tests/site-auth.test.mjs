import test from 'node:test'
import assert from 'node:assert/strict'
import {checkPassword,sessionCookie,hasSession} from '../server/site-auth.mjs'
test('single site login verifies password and signed cookie',()=>{const prior=process.env.HMS_SITE_PASSWORD;try{process.env.HMS_SITE_PASSWORD='example-test-password-123';assert.equal(checkPassword('wrong'),false);assert.equal(checkPassword(process.env.HMS_SITE_PASSWORD),true);const now=Date.now(),cookie=sessionCookie(now).split(';')[0];assert.equal(hasSession({headers:{cookie}},now),true);assert.equal(hasSession({headers:{cookie:cookie+'x'}},now),false);assert.equal(hasSession({headers:{cookie}},now+9*3600000),false)}finally{if(prior===undefined)delete process.env.HMS_SITE_PASSWORD;else process.env.HMS_SITE_PASSWORD=prior}})

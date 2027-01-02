import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID, generateKeyPairSync, createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { query, closePool } from '../src/db/client.js';

test('Google code exchange verifies PKCE, state, nonce, signature and issues an Orvexa session', async t => {
  const issuer = 'https://accounts.google.com';
  const email = randomUUID()+'@example.test';
  const sub = randomUUID();
  const {publicKey, privateKey} = generateKeyPairSync('rsa',{modulusLength:2048});
  Object.assign(process.env,{
    GOOGLE_REDIRECT_URI:'http://localhost:5001/api/auth/google/callback',
    GOOGLE_CLIENT_ID:'mock-client', GOOGLE_CLIENT_SECRET:randomUUID(),
    DATABASE_URL:'postgres://dev:dev@localhost:5432/orvexa_auth_staging_test',
    CLIENT_URL:'http://localhost:5173', NODE_ENV:'development', JWT_SECRET:randomUUID()
  });
  t.after(async () => {
    await query('DELETE FROM users WHERE google_subject=$1',[sub]);
    await closePool();
  });
  let params;
  t.mock.method(globalThis,'fetch',async (url, options) => {
    switch (new URL(url).pathname) {
      case '/.well-known/openid-configuration':
        return Response.json({issuer,authorization_endpoint:issuer+'/auth',token_endpoint:issuer+'/token',
          jwks_uri:issuer+'/keys',id_token_signing_alg_values_supported:['RS256']});
      case '/keys':
        return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256'}]});
      case '/token': {
        const body = new URLSearchParams(options.body);
        const challenge = createHash('sha256').update(body.get('code_verifier')).digest('base64url');
        assert.ok(challenge === params.get('code_challenge'));
        const nonce = body.get('code') === 'invalid' ? 'incorrect' : params.get('nonce');
        const id_token = jwt.sign({sub,email,email_verified:true,nonce},privateKey,
          {algorithm:'RS256',keyid:'test',audience:'mock-client',issuer,expiresIn:'5m'});
        return Response.json({access_token:'unused',token_type:'Bearer',id_token});
      }
      default: throw Error('Unexpected provider request');
    }
  });
  const {startGoogle,finishGoogle} = await import('../src/controllers/google.js');
  for (const code of ['wrong-state','invalid','valid']) {
    const cookies = {};
    let destination;
    const res = {
      set(){return this;}, cookie(name,value){cookies[name]=value;}, clearCookie(){},
      json({url}){params=new URL(url).searchParams;}, redirect(url){destination=url;}
    };
    await startGoogle({},res);
    const state = code === 'wrong-state' ? 'wrong' : params.get('state');
    await finishGoogle({cookies,originalUrl:'/api/auth/google/callback?code='+code+'&state='+state},res);
    const success = code === 'valid';
    assert.equal(destination,process.env.CLIENT_URL+(success?'/app':'/login?google=failed'));
    assert.equal(Boolean(cookies.orvexa_session),success);
  }
});

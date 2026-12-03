'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../..'),req=createRequire(path.join(root,'package.json')),folder=path.join(__dirname,'evidencias');
const read=name=>JSON.parse(fs.readFileSync(path.join(folder,name),'utf8'));
const text=name=>{const bytes=fs.readFileSync(path.join(folder,name));return bytes[0]===255&&bytes[1]===254?bytes.toString('utf16le'):bytes.toString('utf8');};
const backend=read('L6-backend-jest.json');assert.equal(backend.success,true);assert.equal(backend.numFailedTests,0);
const coverage=req('istanbul-lib-coverage').createCoverageMap(backend.coverageMap).getCoverageSummary().toJSON();
const thresholds={statements:80,branches:70,functions:65,lines:80};
for(const [kind,minimum]of Object.entries(thresholds))assert.ok(coverage[kind].pct>=minimum);
const integrations={};
for(const [name,count]of Object.entries({'L1-schema.json':9,'L2-integracao.json':13,'L3-integracao.json':15,'L4-integracao.json':12,
 'L6-edge.json':4,'L1-schema-mysql84.json':9,'L4-integracao-mysql84.json':12})){
 const report=read(name);assert.equal(report.failed,0,name);assert.equal(report.passed,count,name);integrations[name]=count;
}
const db=read('L2-db-jest.json');assert.equal(db.success,true);assert.equal(db.numFailedTests,0);
const mocked=text('L6-playwright-completo.log'),real=text('L6-playwright-real.log'),image=text('L6-playwright-pacote.log');
assert.match(mocked,/17 passed \(/);assert.match(real,/2 passed \(/);assert.match(image,/2 passed \(/);
const frontend=text('L6-frontend.log');assert.match(frontend,/pass 11/);assert.match(frontend,/fail 0/);
const audit=read('L6-npm-audit.json');assert.equal(audit.metadata.vulnerabilities.high,0);assert.equal(audit.metadata.vulnerabilities.critical,0);
const smoke=read('L6-image-smoke.json');assert.equal(smoke.apiLogs,true);assert.equal(smoke.frontendLogs,true);
const summary={stage:'L6',checkedAtUtc:new Date().toISOString(),readyForRelease:true,backend:{tests:backend.numPassedTests,suites:backend.numPassedTestSuites,
 coverage:Object.fromEntries(Object.keys(thresholds).map(kind=>[kind,coverage[kind].pct]))},frontendTests:11,playwrightMocked:17,playwrightReal:2,
 realScenariosRepeatedOnFinalImage:true,mysql80Scenarios:9+13+15+12+4+db.numPassedTests,mysql84Scenarios:21,integrations,
 dbJestTests:db.numPassedTests,productionDependencyVulnerabilities:audit.metadata.vulnerabilities,finalLocalImage:smoke,
 outbox:{applicable:false,reason:'Gravacao sincrona na mesma transacao; replay do escritor testado por UUID'}};
fs.writeFileSync(path.join(folder,'L6-validation.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary,null,2));

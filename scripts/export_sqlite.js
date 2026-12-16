const Database = require('better-sqlite3');
const fs = require('fs');
const path=require('path');
const dbPath=require('path').resolve(__dirname, '..', '..', 'database.sqlite');
const db=new Database(dbPath);

function exportTable(table){
  const rows=db.prepare(`SELECT * FROM ${table}`).all();
  const headers=rows.length>0?Object.keys(rows[0]):[];
  const csv=[headers.join(',')].concat(rows.map(r=>headers.map(h=>"\""+String(r[h]).replace(/"/g,'""')+"\"" ).join(','))).join('\n');
  fs.writeFileSync(path.join(__dirname, table+'.csv'),csv);
  console.log(`exported ${table}`);
}

['users','email_verification_tokens','phone_verification_rate_limits','categories','listings','favorites','messages','sales','offers','listing_reports','moderation_actions','admin_notifications','user_notifications','audit_logs'].forEach(exportTable);

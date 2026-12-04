// Gera hashes bcrypt para senhas (usado para montar o seed do init.sql).
// Uso: node scripts/gerarHashes.mjs "Senha1" "Senha2" ...
import bcrypt from "bcryptjs";

const senhas = process.argv.slice(2);
if (senhas.length === 0) {
    console.error('Uso: node scripts/gerarHashes.mjs "Senha1" "Senha2" ...');
    process.exit(1);
}

for (const senha of senhas) {
    console.log(`${senha}\t${await bcrypt.hash(senha, 10)}`);
}

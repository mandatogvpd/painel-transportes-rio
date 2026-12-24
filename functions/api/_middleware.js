// Passa por todas as rotas de /api/* e põe os cabeçalhos de segurança (../_lib/cabecalhos.js). Fica em functions/api/, e não na
// raiz, para que as páginas e os arquivos do site continuem estáticos, sem gastar a cota de Functions.
import { protegerApi } from "../_lib/cabecalhos.js";

export const onRequest = (context) => protegerApi(context);

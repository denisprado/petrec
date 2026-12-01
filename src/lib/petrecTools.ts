import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

export type PetRecToolKind = "read" | "write";

export interface PetRecToolSchema {
  name: string;
  kind: PetRecToolKind;
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, any>;
    required?: string[];
  };
}

export interface PetRecToolExecutionResult {
  ok: boolean;
  toolName: string;
  kind: PetRecToolKind;
  humanSummary: string;
  data?: Record<string, any>;
  actionTaken?: string;
  nextState?: string;
  pendingActionPayload?: string;
  newActivePetId?: string;
}

export interface PetRecReadSnapshot {
  pet: any;
  allPets: any[];
  inventory: Array<{
    _id: any;
    name: string;
    category: string;
    unit: string;
    currentQuantity: number;
    dailyConsumption: number;
    purchaseLeadTimeDays: number;
    status: string;
    medicationId?: any;
    forecast: {
      daysRemaining: number;
      estimatedEndDate: Date | null;
      status: string;
      comprarAteLabel: string;
    };
  }>;
  administrationsToday: any[];
  medications: any[];
  health: {
    weights: any[];
    vaccines: any[];
    appointments: any[];
    clinicalNotes: any[];
  };
  shoppingList: any[];
}

/**
 * Registro canônico de ferramentas do PetRec (desacoplado do transporte).
 * Usado diretamente pelo Agente Conversacional do WhatsApp (Gemini Interactions API)
 * e pronto para ser exposto via MCP Server na Fase 2.
 */
export const PETREC_TOOL_DEFINITIONS: PetRecToolSchema[] = [
  // ========================
  // FERRAMENTAS DE LEITURA
  // ========================
  {
    name: "get_today_overview",
    kind: "read",
    description:
      "Retorna a visão completa do dia para o pet em foco: doses de medicamentos de hoje (pendentes, administradas e puladas), compromissos/consultas de hoje e dos próximos 7 dias, itens com estoque baixo/crítico, lista de compras pendente e modo de rotina. Ideal para perguntas como 'O que tem para hoje?', 'Como está o dia?', 'Qual a rotina de hoje?' ou 'Esqueci alguma coisa hoje?'.",
    inputSchema: {
      type: "object",
      properties: {
        includeUpcomingDays: {
          type: "number",
          description: "Quantos dias à frente incluir para compromissos próximos (padrão: 7).",
        },
      },
    },
  },
  {
    name: "get_inventory_status",
    kind: "read",
    description:
      "Consulta o estoque atual do pet (ração, medicamentos, suplementos, petiscos ou higiene), com saldo, consumo diário, duração estimada em dias, previsão de término e status de alerta. Pode filtrar por nome de item específico (suporta sinônimos e dosagem) ou retornar todos os itens.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: {
          type: "string",
          description: "Nome opcional de um item específico (ex: 'ração', 'Syntroid 200mcg', 'Bezafibrato').",
        },
        onlyAlerts: {
          type: "boolean",
          description: "Quando true, retorna apenas itens em status CRITICO ou ATENCAO.",
        },
      },
    },
  },
  {
    name: "get_health_summary",
    kind: "read",
    description:
      "Consulta o prontuário e saúde do pet: notas clínicas recentes, histórico de peso, carteira de vacinação (incluindo próximos reforços) e consultas/exames agendados.",
    inputSchema: {
      type: "object",
      properties: {
        section: {
          type: "string",
          enum: ["all", "notes", "weights", "vaccines", "appointments"],
          description: "Seção desejada do prontuário (padrão: 'all').",
        },
      },
    },
  },
  {
    name: "list_pets",
    kind: "read",
    description:
      "Lista todos os pets vinculados ao tutor, indicando o pet em foco, peso, espécie e código de compartilhamento.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_medications",
    kind: "read",
    description:
      "Lista a ficha completa de todos os medicamentos cadastrados para o pet, com posologia, horários, instruções e saldo em estoque.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_appointments",
    kind: "read",
    description: "Lista os próximos compromissos, consultas e exames agendados para o pet.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_purchases",
    kind: "read",
    description:
      "Lista o histórico financeiro de compras registradas para o pet (valores em R$, datas e fornecedores).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "list_pet_members",
    kind: "read",
    description:
      "Lista todos os tutores e profissionais vinculados ao pet atual e suas preferências de notificação no WhatsApp.",
    inputSchema: { type: "object", properties: {} },
  },

  // ========================
  // FERRAMENTAS DE ESCRITA
  // ========================
  {
    name: "switch_active_pet",
    kind: "write",
    description:
      "Alterna o pet em foco na conversa quando o tutor pergunta ou pede uma ação para outro pet cadastrado na sua conta.",
    inputSchema: {
      type: "object",
      properties: {
        petName: {
          type: "string",
          description: "Nome do pet cadastrado para o qual deseja alternar.",
        },
      },
      required: ["petName"],
    },
  },
  {
    name: "record_feeding_exception",
    kind: "write",
    description:
      "Registra que o pet NÃO comeu toda ou parte da ração (jejum, sobrou comida no pote, deixou metade, não quis jantar). Preserva ou estorna a quantidade não consumida no estoque.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: {
          type: "string",
          description: "Nome do item de ração/alimento se especificado pelo tutor.",
        },
        quantityNotConsumedGrams: {
          type: "number",
          description: "Quantidade exata em gramas que NÃO foi consumida (ex: 150).",
        },
        fractionOfMealNotConsumed: {
          type: "number",
          description:
            "Fração da refeição não consumida se não houver gramas exatas (ex: 0.5 para metade do pote, 1 para uma refeição inteira não comida, 2 para jejum do dia inteiro).",
        },
        reason: {
          type: "string",
          description: "Motivo resumido da exceção (ex: 'Deixou metade do pote pela manhã').",
        },
      },
      required: ["reason"],
    },
  },
  {
    name: "record_feeding_consumption",
    kind: "write",
    description:
      "Registra consumo manual de ração/alimento quando o tutor informa quanto deu ou que o pet comeu.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: { type: "string", description: "Nome da ração se especificado." },
        quantityGrams: { type: "number", description: "Quantidade dada em gramas." },
        notes: { type: "string", description: "Observação opcional." },
      },
      required: ["quantityGrams"],
    },
  },
  {
    name: "update_medication_dose",
    kind: "write",
    description:
      "Atualiza o status de uma dose de medicamento de hoje: marca como 'skipped' (quando NÃO deu, pulou, cuspiu ou vomitou) ou 'administered' (quando administrou).",
    inputSchema: {
      type: "object",
      properties: {
        medicationName: {
          type: "string",
          description: "Nome do medicamento mencionado pelo tutor, se houver.",
        },
        scheduledTimeHint: {
          type: "string",
          description:
            "Horário aproximado ou período da dose mencionada (ex: '08:00', '8h', 'manhã', 'noite').",
        },
        status: {
          type: "string",
          enum: ["administered", "skipped"],
          description:
            "Use 'skipped' se não deu, pulou, cuspiu ou vomitou; 'administered' se aplicou.",
        },
        reason: {
          type: "string",
          description: "Motivo ou detalhe informado pelo tutor (ex: 'Pet cuspiu o comprimido').",
        },
      },
      required: ["status"],
    },
  },
  {
    name: "record_purchase",
    kind: "write",
    description:
      "Registra compra ou reposição de estoque de ração, medicamento ou outro item, com suporte opcional a valor total e loja/fornecedor. IMPORTANTE: se o usuário disser '3 caixas com 30 comprimidos cada', envie quantity = 90 (total de comprimidos) e unit = 'comprimidos', além de incluir o texto original em notes.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: {
          type: "string",
          description:
            "Nome do produto comprado incluindo dosagem se houver (ex: 'ração', 'Syntroid 200mcg', 'Ácido Ursodesoxicólico 300mg').",
        },
        quantity: {
          type: "number",
          description:
            "Quantidade TOTAL numérica comprada na unidade informada (já multiplicando caixas × comprimidos se aplicável).",
        },
        unit: {
          type: "string",
          description:
            "Unidade de consumo (ex: 'kg', 'g', 'comprimidos', 'cápsulas', 'unidades', 'ml').",
        },
        totalPrice: {
          type: "number",
          description: "Valor total pago em reais (opcional, ex: 250).",
        },
        unitPrice: {
          type: "number",
          description: "Valor unitário pago em reais (opcional).",
        },
        supplier: {
          type: "string",
          description: "Loja, clínica ou fornecedor onde comprou (opcional, ex: 'Cobasi', 'Petz').",
        },
        notes: {
          type: "string",
          description: "Texto/observação original da compra (útil para auditoria e validação).",
        },
      },
      required: ["itemName", "quantity"],
    },
  },
  {
    name: "adjust_stock",
    kind: "write",
    description:
      "Define a quantidade exata atual de um item após pesagem ou contagem física (ex: 'pesei o balde e tem 4,2kg', 'sobrou apenas 6 comprimidos na cartela').",
    inputSchema: {
      type: "object",
      properties: {
        itemName: {
          type: "string",
          description: "Nome ou categoria do item contado/pesado (ex: 'ração', 'Apoquel').",
        },
        newQuantity: {
          type: "number",
          description: "Nova quantidade total apurada na unidade informada.",
        },
        unit: {
          type: "string",
          description: "Unidade informada pelo tutor (ex: 'kg', 'g', 'comprimidos', 'unidades').",
        },
        notes: {
          type: "string",
          description: "Detalhe do ajuste físico.",
        },
      },
      required: ["newQuantity"],
    },
  },
  {
    name: "record_weight",
    kind: "write",
    description: "Registra uma nova pesagem do pet em quilogramas (kg).",
    inputSchema: {
      type: "object",
      properties: {
        weightKg: { type: "number", description: "Peso em quilogramas." },
        notes: { type: "string", description: "Observações opcionais." },
      },
      required: ["weightKg"],
    },
  },
  {
    name: "record_clinical_note",
    kind: "write",
    description:
      "Salva uma nota de diário de sintomas, comportamento ou observação clínica no prontuário do pet (ex: diarreia, coceira na orelha, incontinência urinária, apatia, vômito).",
    inputSchema: {
      type: "object",
      properties: {
        content: {
          type: "string",
          description: "Descrição clara da observação clínica ou sintoma.",
        },
      },
      required: ["content"],
    },
  },
  {
    name: "record_vaccine",
    kind: "write",
    description:
      "Cadastra uma vacina, vermífugo ou antipulgas aplicado no pet (por texto, áudio ou foto da carteira de vacinação).",
    inputSchema: {
      type: "object",
      properties: {
        vaccineName: {
          type: "string",
          description: "Nome da vacina ou imunizante (ex: 'Vacina V10', 'Antirrábica', 'Vermífugo').",
        },
        applicationDate: {
          type: "string",
          description: "Data da aplicação em YYYY-MM-DD (padrão: hoje).",
        },
        nextDueDate: {
          type: "string",
          description: "Data do próximo reforço em YYYY-MM-DD, se informada.",
        },
        veterinarian: {
          type: "string",
          description: "Nome do veterinário/clínica, se constar.",
        },
        crmv: { type: "string", description: "CRMV se informado." },
        batch: { type: "string", description: "Número do lote da vacina, se informado." },
        notes: { type: "string", description: "Observações adicionais." },
      },
      required: ["vaccineName"],
    },
  },
  {
    name: "create_medication",
    kind: "write",
    description:
      "Cadastra um novo medicamento e seu cronograma de horários na rotina do pet (seja por receita em foto/áudio ou texto como 'Gengibre toma Sepurim 20mg e Retenic 5mg', chamando uma vez para cada medicamento).",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Nome do medicamento (ex: 'Apoquel', 'Sepurim', 'Retenic').",
        },
        dosage: {
          type: "string",
          description: "Concentração ou dosagem (ex: '20mg', '5mg', '5,4mg', '50mg/ml').",
        },
        unit: {
          type: "string",
          description: "Unidade posológica (ex: 'comprimidos', 'gotas', 'ml').",
        },
        times: {
          type: "array",
          items: { type: "string" },
          description: "Horários diários no formato HH:mm (ex: ['08:00', '20:00']).",
        },
        quantityPerAdministration: {
          type: "number",
          description: "Quantidade por dose (padrão: 1).",
        },
        initialStockQuantity: {
          type: "number",
          description: "Quantidade inicial comprada/em estoque (padrão: 10).",
        },
        instructions: {
          type: "string",
          description: "Instruções ou observações da receita.",
        },
        veterinarian: {
          type: "string",
          description: "Veterinário prescritor, se houver.",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "create_inventory_item",
    kind: "write",
    description:
      "Cadastra um novo item de ração, petisco ou higiene no estoque do pet mesmo sem compra inicial (ex: 'Cadastre Fresh Meat para o Tonico').",
    inputSchema: {
      type: "object",
      properties: {
        name: {
          type: "string",
          description: "Nome do produto ou ração (ex: 'Fresh Meat', 'Ração Premier').",
        },
        category: {
          type: "string",
          description: "Categoria: 'racao', 'petisco', 'higiene' ou 'outro'.",
        },
        unit: {
          type: "string",
          description: "Unidade padrão: 'g' para ração ou 'unidades'.",
        },
        initialQuantity: {
          type: "number",
          description: "Quantidade inicial em estoque na unidade definida (padrão: 0).",
        },
        notes: {
          type: "string",
          description: "Observação opcional.",
        },
      },
      required: ["name"],
    },
  },
  {
    name: "update_daily_consumption",
    kind: "write",
    description:
      "Configura ou altera o consumo diário padrão de uma ração/item no estoque (ex: 'O consumo diário de ração é 240g', 'O Gengibre come 240g por dia').",
    inputSchema: {
      type: "object",
      properties: {
        itemName: {
          type: "string",
          description: "Nome da ração se especificado.",
        },
        dailyQuantityGrams: {
          type: "number",
          description: "Quantidade consumida por dia em gramas.",
        },
      },
      required: ["dailyQuantityGrams"],
    },
  },
  {
    name: "create_pet",
    kind: "write",
    description:
      "Cadastra um novo pet/animal na conta do tutor (ex: 'Cadastre o Serelepe, meu saruê de estimação', 'Adotei um gato chamado Tom de 4kg').",
    inputSchema: {
      type: "object",
      properties: {
        name: { type: "string", description: "Nome do pet." },
        species: {
          type: "string",
          description:
            "Espécie do animal (ex: 'Cão', 'Gato', 'Ave', 'Roedor', 'Saruê', 'Réptil', 'Furão').",
        },
        breed: { type: "string", description: "Raça (opcional, ex: 'SRD')." },
        sex: { type: "string", description: "'Macho' ou 'Fêmea' (opcional)." },
        weightKg: { type: "number", description: "Peso inicial em kg (opcional)." },
        birthDate: { type: "string", description: "Data de nascimento em YYYY-MM-DD (opcional)." },
        notes: { type: "string", description: "Observações iniciais sobre o pet." },
      },
      required: ["name", "species"],
    },
  },
  {
    name: "update_pet",
    kind: "write",
    description:
      "Atualiza dados cadastrais do pet (nome, espécie, raça, sexo, nascimento, microchip, cor, observações) ou alterna o modo de rotina ('manual' ou 'automatic_by_exception').",
    inputSchema: {
      type: "object",
      properties: {
        petName: { type: "string", description: "Nome do pet se diferente do atual em foco." },
        newName: { type: "string", description: "Novo nome do pet." },
        species: { type: "string", description: "Nova espécie." },
        breed: { type: "string", description: "Raça atualizada." },
        sex: { type: "string", description: "'Macho' ou 'Fêmea'." },
        birthDate: { type: "string", description: "Data de nascimento YYYY-MM-DD." },
        microchip: { type: "string", description: "Número de microchip." },
        color: { type: "string", description: "Pelagem / cor." },
        notes: { type: "string", description: "Observações do perfil." },
        routineMode: {
          type: "string",
          enum: ["manual", "automatic_by_exception"],
          description: "Define modo de controle de rotina: 'manual' ou 'automatic_by_exception'.",
        },
      },
    },
  },
  {
    name: "delete_pet",
    kind: "write",
    description:
      "Exclui permanentemente um pet cadastrado na conta do tutor. Só chame quando o tutor confirmar explicitamente a exclusão.",
    inputSchema: {
      type: "object",
      properties: {
        petName: { type: "string", description: "Nome exato ou aproximado do pet a excluir." },
      },
      required: ["petName"],
    },
  },
  {
    name: "update_medication",
    kind: "write",
    description:
      "Edita horários, dosagem, quantidade por dose, nome, instruções ou estoque de um medicamento já cadastrado.",
    inputSchema: {
      type: "object",
      properties: {
        medicationName: { type: "string", description: "Nome do medicamento existente." },
        newName: { type: "string", description: "Novo nome (opcional)." },
        dosage: { type: "string", description: "Nova dosagem/concentração (opcional)." },
        unit: { type: "string", description: "Unidade posológica (opcional)." },
        times: {
          type: "array",
          items: { type: "string" },
          description: "Novos horários diários HH:mm (opcional).",
        },
        quantityPerAdministration: {
          type: "number",
          description: "Dose por administração (opcional).",
        },
        currentQuantity: { type: "number", description: "Novo saldo em estoque (opcional)." },
        instructions: { type: "string", description: "Novas instruções de uso (opcional)." },
        veterinarian: { type: "string", description: "Veterinário prescritor (opcional)." },
      },
      required: ["medicationName"],
    },
  },
  {
    name: "delete_medication",
    kind: "write",
    description:
      "Exclui ou suspende permanentemente um medicamento do pet (removendo cronograma e estoque vinculado).",
    inputSchema: {
      type: "object",
      properties: {
        medicationName: { type: "string", description: "Nome do medicamento a remover." },
      },
      required: ["medicationName"],
    },
  },
  {
    name: "delete_inventory_item",
    kind: "write",
    description:
      "Remove um item cadastrado no estoque (ração, petisco, higiene ou medicamento vinculado).",
    inputSchema: {
      type: "object",
      properties: {
        itemName: { type: "string", description: "Nome do item a excluir do estoque." },
      },
      required: ["itemName"],
    },
  },
  {
    name: "update_inventory_lead_time",
    kind: "write",
    description:
      "Altera a antecedência em dias para alertas de recompra de um item do estoque.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: { type: "string", description: "Nome do item no estoque." },
        purchaseLeadTimeDays: {
          type: "number",
          description: "Quantidade de dias de antecedência para aviso.",
        },
      },
      required: ["itemName", "purchaseLeadTimeDays"],
    },
  },
  {
    name: "add_shopping_list_item",
    kind: "write",
    description: "Adiciona manualmente um item na lista de compras compartilhada do pet.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: {
          type: "string",
          description: "Nome do item a adicionar (ex: 'Coleira antipulgas').",
        },
        quantity: { type: "number", description: "Quantidade sugerida (padrão 1)." },
        unit: { type: "string", description: "Unidade (padrão 'un')." },
      },
      required: ["itemName"],
    },
  },
  {
    name: "toggle_shopping_list_item",
    kind: "write",
    description: "Marca ou desmarca um item da lista de compras como comprado/pendente.",
    inputSchema: {
      type: "object",
      properties: {
        itemName: { type: "string", description: "Nome do item na lista de compras." },
        isPurchased: {
          type: "boolean",
          description: "true para marcar como comprado, false para pendente.",
        },
      },
      required: ["itemName"],
    },
  },
  {
    name: "record_appointment",
    kind: "write",
    description: "Agenda uma consulta, exame, retorno, cirurgia ou banho/tosa para o pet.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Título do compromisso (ex: 'Consulta dermatológica')." },
        type: {
          type: "string",
          description: "'consulta', 'exame', 'retorno', 'vacinacao', 'banho_tosa' ou 'cirurgia'.",
        },
        date: { type: "string", description: "Data em YYYY-MM-DD." },
        time: { type: "string", description: "Horário HH:mm." },
        veterinarian: { type: "string", description: "Nome do veterinário (opcional)." },
        location: { type: "string", description: "Clínica ou endereço (opcional)." },
        notes: { type: "string", description: "Observações adicionais (opcional)." },
      },
      required: ["title", "date", "time"],
    },
  },
  {
    name: "review_prescription",
    kind: "write",
    description: "Aprova ou recusa uma prescrição veterinária pendente de aprovação do tutor.",
    inputSchema: {
      type: "object",
      properties: {
        medicationName: {
          type: "string",
          description: "Nome do medicamento prescrito (opcional se houver só 1).",
        },
        action: { type: "string", enum: ["approve", "reject"], description: "'approve' ou 'reject'." },
        initialStockQuantity: {
          type: "number",
          description: "Estoque inicial ao aprovar (padrão 10).",
        },
        notes: { type: "string", description: "Justificativa opcional ao recusar." },
      },
      required: ["action"],
    },
  },
  {
    name: "manage_health_record",
    kind: "write",
    description:
      "Edita ou exclui um registro no prontuário/saúde do pet (nota clínica, pesagem, vacina ou compromisso).",
    inputSchema: {
      type: "object",
      properties: {
        recordType: {
          type: "string",
          enum: ["clinical_note", "weight", "vaccine", "appointment"],
          description: "Tipo de registro.",
        },
        action: { type: "string", enum: ["edit", "delete"], description: "'edit' ou 'delete'." },
        targetHint: {
          type: "string",
          description: "Nome da vacina, título do compromisso ou trecho da nota (opcional).",
        },
        newContent: { type: "string", description: "Novo texto para nota clínica." },
        newWeightKg: { type: "number", description: "Novo peso em kg." },
        newTitle: { type: "string", description: "Novo título/nome para vacina ou compromisso." },
        newDate: { type: "string", description: "Nova data YYYY-MM-DD." },
        newTime: { type: "string", description: "Novo horário HH:mm." },
        newNextDueDate: {
          type: "string",
          description: "Nova data de reforço da vacina YYYY-MM-DD.",
        },
      },
      required: ["recordType", "action"],
    },
  },
  {
    name: "get_pet_share_code_or_invite",
    kind: "write",
    description:
      "Retorna o código permanente de compartilhamento do pet (PET-XXXXXX) ou gera um novo código/link de convite (CONV-XXXXXX) para outro tutor/veterinário.",
    inputSchema: {
      type: "object",
      properties: {
        createInvite: {
          type: "boolean",
          description: "true para gerar um convite nominal CONV-XXXXXX.",
        },
        invitedName: { type: "string", description: "Nome da pessoa convidada (opcional)." },
        invitedEmail: { type: "string", description: "E-mail do convidado (opcional)." },
        invitedPhone: { type: "string", description: "WhatsApp/telefone do convidado (opcional)." },
        role: {
          type: "string",
          description:
            "Papel: 'caregiver' (tutor familiar), 'vet_limited' (veterinário), 'caregiver_pro' (cuidador) ou 'viewer'.",
        },
        accessDays: {
          type: "number",
          description: "Dias de validade para profissionais (opcional, ex: 30).",
        },
      },
    },
  },
  {
    name: "toggle_whatsapp_notifications",
    kind: "write",
    description:
      "Ativa, silencia ou personaliza por categoria (estoque/compras, remédios, ração/alimentação, vacinas, notas clínicas, consultas/peso) as notificações do WhatsApp para você ou, sendo proprietário, para outro membro/veterinário do pet.",
    inputSchema: {
      type: "object",
      properties: {
        enabled: {
          type: "boolean",
          description: "true para ativar, false para silenciar.",
        },
        categories: {
          type: "array",
          items: { type: "string" },
          description:
            "Categorias opcionais: 'stock', 'medications', 'feeding', 'vaccinations', 'notes', 'appointments'.",
        },
        onlyCategories: {
          type: "boolean",
          description:
            "Quando true, mantém ativas apenas as categorias em 'categories' e silencia as demais.",
        },
        targetMemberName: {
          type: "string",
          description:
            "Nome ou papel do membro-alvo (ex: 'Dra. Camila', 'veterinário') quando o proprietário quer gerenciar alertas de outra pessoa.",
        },
        showCurrent: {
          type: "boolean",
          description: "true para apenas consultar suas preferências atuais de notificação.",
        },
      },
    },
  },
];

export const PETREC_TOOL_KIND_MAP: Record<string, PetRecToolKind> = Object.fromEntries(
  PETREC_TOOL_DEFINITIONS.map((t) => [t.name, t.kind])
);

/**
 * Converte as definições canônicas para o formato esperado pela Gemini Interactions API.
 */
export function toGeminiFunctionTools() {
  return PETREC_TOOL_DEFINITIONS.map((tool) => ({
    type: "function" as const,
    name: tool.name,
    description: tool.description,
    parameters: tool.inputSchema,
  }));
}

/**
 * Converte as definições canônicas para o formato padrão MCP (Phase 2 ready).
 */
export function toMcpToolDefinitions() {
  return PETREC_TOOL_DEFINITIONS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
  }));
}

function getTodayIsoBrazil(): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback abaixo
  }
  return format(new Date(), "yyyy-MM-dd");
}

function extractTimeHHmm(scheduledAt: string): string {
  const m = String(scheduledAt || "").match(/T(\d{2}:\d{2})/);
  if (m) return m[1];
  const m2 = String(scheduledAt || "").match(/(\d{2}:\d{2})/);
  return m2 ? m2[1] : "08:00";
}

function formatDateBrShort(isoDate: string): string {
  const m = String(isoDate || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function isCriticalStockStatus(status: string): boolean {
  return (
    status === "SEM ESTOQUE" ||
    status === "COMPRAR AGORA" ||
    status === "ESTOQUE INSUFICIENTE" ||
    status === "CRITICO"
  );
}

/**
 * Constrói a visão completa do dia ("O que tem para hoje?") em formato estruturado + resumo amigável.
 */
export function buildTodayOverview(
  snapshot: PetRecReadSnapshot,
  includeUpcomingDays = 7
): PetRecToolExecutionResult {
  const todayIso = getTodayIsoBrazil();
  const petName = snapshot.pet.name;

  const doses = (snapshot.administrationsToday || [])
    .map((a) => ({
      medication: a.medication?.name || "Medicamento",
      dosage: a.medication?.dosage || "",
      time: extractTimeHHmm(a.scheduledAt),
      quantity: a.quantity,
      unit: a.medication?.unit || "un",
      status: a.status as string, // "pending" | "administered" | "skipped"
      administeredBy: a.administeredBy?.name || null,
    }))
    .sort((a, b) => a.time.localeCompare(b.time));

  const pendingDoses = doses.filter(
    (d) => d.status !== "administered" && d.status !== "skipped"
  );
  const administeredDoses = doses.filter((d) => d.status === "administered");
  const skippedDoses = doses.filter((d) => d.status === "skipped");

  const todayDateMs = new Date(`${todayIso}T00:00:00`).getTime();
  const horizonMs = todayDateMs + Math.max(1, includeUpcomingDays) * 24 * 60 * 60 * 1000;

  const sortedAppts = [...(snapshot.health.appointments || [])].sort((a, b) =>
    `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)
  );

  const todayAppointments = sortedAppts
    .filter((a) => String(a.date || "").startsWith(todayIso))
    .map((a) => ({
      title: a.title,
      type: a.type,
      date: a.date,
      time: a.time,
      veterinarian: a.veterinarian || null,
      location: a.location || null,
    }));

  const upcomingAppointments = sortedAppts
    .filter((a) => {
      const iso = String(a.date || "").slice(0, 10);
      if (!iso || iso === todayIso) return false;
      const ms = new Date(`${iso}T00:00:00`).getTime();
      return !isNaN(ms) && ms > todayDateMs && ms <= horizonMs;
    })
    .slice(0, 5)
    .map((a) => ({
      title: a.title,
      type: a.type,
      date: a.date,
      time: a.time,
      veterinarian: a.veterinarian || null,
    }));

  const stockAlerts = (snapshot.inventory || [])
    .filter((i) => i.forecast.status !== "OK")
    .sort((a, b) => a.forecast.daysRemaining - b.forecast.daysRemaining)
    .map((i) => ({
      name: i.name,
      category: i.category,
      currentQuantity: i.currentQuantity,
      unit: i.unit,
      daysRemaining:
        i.forecast.daysRemaining === Infinity ? null : Math.round(i.forecast.daysRemaining),
      status: i.forecast.status,
      comprarAte: i.forecast.comprarAteLabel,
    }));

  const pendingShopping = (snapshot.shoppingList || [])
    .filter((s) => !s.isPurchased)
    .map((s) => ({
      name: s.customName || s.inventoryItem?.name || "Item",
      quantity: s.quantity || 1,
      unit: s.unit || "un",
    }));

  // Montar texto humano amigável (usado tanto no fallback quanto como referência)
  const sections: string[] = [];
  sections.push(
    `📅 *Resumo de hoje (${formatDateBrShort(todayIso)}) — ${petName}*`
  );

  if (doses.length === 0) {
    sections.push(`💊 *Remédios:* Nenhuma dose agendada para hoje.`);
  } else {
    const lines: string[] = [];
    for (const d of doses) {
      const icon = d.status === "administered" ? "✅" : d.status === "skipped" ? "⏭️" : "⏳";
      const statusLabel =
        d.status === "administered"
          ? "administrado"
          : d.status === "skipped"
          ? "pulado"
          : "pendente";
      lines.push(
        `  ${icon} *${d.time}* — ${d.medication}${d.dosage ? ` (${d.dosage})` : ""}: ${d.quantity} ${d.unit} _(${statusLabel})_`
      );
    }
    sections.push(
      `💊 *Remédios de hoje* (${pendingDoses.length} pendente(s), ${administeredDoses.length} dada(s)):\n${lines.join("\n")}`
    );
  }

  if (todayAppointments.length > 0) {
    const lines = todayAppointments.map(
      (a) =>
        `  • *${a.time}* — ${a.title}${a.veterinarian ? ` (${a.veterinarian})` : ""}${a.location ? ` • ${a.location}` : ""}`
    );
    sections.push(`🩺 *Compromissos de hoje:*\n${lines.join("\n")}`);
  } else if (upcomingAppointments.length > 0) {
    const next = upcomingAppointments[0];
    sections.push(
      `🩺 *Compromissos:* Nenhum hoje. Próximo: *${next.title}* em ${formatDateBrShort(next.date)} às ${next.time}.`
    );
  } else {
    sections.push(`🩺 *Compromissos:* Nenhum agendado para hoje.`);
  }

  if (stockAlerts.length > 0) {
    const lines = stockAlerts.slice(0, 4).map((s) => {
      const icon = isCriticalStockStatus(s.status) ? "🔴" : "🟡";
      const daysTxt =
        s.daysRemaining !== null ? ` (~${s.daysRemaining} dia(s))` : "";
      return `  ${icon} *${s.name}*: ${s.currentQuantity} ${s.unit}${daysTxt} _(${s.status})_`;
    });
    sections.push(`📦 *Alertas de estoque:*\n${lines.join("\n")}`);
  } else {
    sections.push(`📦 *Estoque:* Tudo em dia, sem itens em alerta.`);
  }

  if (pendingShopping.length > 0) {
    sections.push(
      `🛒 *Lista de compras:* ${pendingShopping.length} item(ns) pendente(s) (${pendingShopping
        .slice(0, 3)
        .map((i) => i.name)
        .join(", ")}${pendingShopping.length > 3 ? "..." : ""}).`
    );
  }

  const nextStepHint =
    pendingDoses.length > 0
      ? `💬 _Quer que eu já marque alguma dose como dada, ou precisa registrar algo de hoje?_`
      : stockAlerts.length > 0
      ? `💬 _Quer adicionar algum item em alerta na lista de compras ou registrar uma reposição?_`
      : `💬 _Precisa registrar alguma observação, peso ou compromisso para ${petName}?_`;

  sections.push(nextStepHint);

  return {
    ok: true,
    toolName: "get_today_overview",
    kind: "read",
    actionTaken: "today_overview_checked",
    humanSummary: sections.join("\n\n"),
    data: {
      petName,
      today: todayIso,
      routineMode: snapshot.pet.routineMode || "automatic_by_exception",
      dosesSummary: {
        total: doses.length,
        pendingCount: pendingDoses.length,
        administeredCount: administeredDoses.length,
        skippedCount: skippedDoses.length,
        items: doses,
      },
      todayAppointments,
      upcomingAppointments,
      stockAlerts,
      pendingShoppingList: pendingShopping,
    },
  };
}

/**
 * Constrói resumo estruturado do estoque (geral ou filtrado).
 */
export function buildInventoryStatusResult(
  snapshot: PetRecReadSnapshot,
  matchedItems: PetRecReadSnapshot["inventory"],
  opts: { itemName?: string; onlyAlerts?: boolean }
): PetRecToolExecutionResult {
  const petName = snapshot.pet.name;
  let items = matchedItems;

  if (opts.onlyAlerts) {
    items = items.filter((i) => i.forecast.status !== "OK");
  }

  const serialized = items.map((i) => ({
    name: i.name,
    category: i.category,
    currentQuantity: i.currentQuantity,
    unit: i.unit,
    dailyConsumption: i.dailyConsumption,
    daysRemaining:
      i.forecast.daysRemaining === Infinity ? null : Math.round(i.forecast.daysRemaining),
    estimatedEndDate: i.forecast.estimatedEndDate
      ? format(i.forecast.estimatedEndDate, "dd/MM/yyyy", { locale: ptBR })
      : null,
    comprarAte: i.forecast.comprarAteLabel,
    status: i.forecast.status,
  }));

  if (serialized.length === 0) {
    const emptyMsg = opts.onlyAlerts
      ? `📦 *Estoque de ${petName}:* Nenhum item em alerta crítico ou atenção no momento!`
      : opts.itemName
      ? `📦 Não encontrei *"${opts.itemName}"* no estoque de *${petName}*.`
      : `📦 *${petName}* ainda não possui itens cadastrados no estoque.`;
    return {
      ok: true,
      toolName: "get_inventory_status",
      kind: "read",
      actionTaken: "inventory_checked",
      humanSummary: emptyMsg,
      data: { petName, query: opts.itemName || null, items: [] },
    };
  }

  const lines = serialized.map((i) => {
    const icon = isCriticalStockStatus(i.status)
      ? "🔴"
      : i.status !== "OK"
      ? "🟡"
      : "🟢";
    const dur =
      i.daysRemaining !== null
        ? `~${i.daysRemaining} dia(s)${i.estimatedEndDate ? ` (até ${i.estimatedEndDate})` : ""}`
        : "sob demanda";
    return `${icon} *${i.name}*: ${i.currentQuantity} ${i.unit} • ${dur} (${i.status})`;
  });

  return {
    ok: true,
    toolName: "get_inventory_status",
    kind: "read",
    actionTaken: "inventory_checked",
    humanSummary: `📦 *Estoque de ${petName}:*\n\n${lines.join("\n")}`,
    data: {
      petName,
      query: opts.itemName || null,
      onlyAlerts: Boolean(opts.onlyAlerts),
      items: serialized,
    },
  };
}

/**
 * Constrói resumo estruturado de saúde/prontuário.
 */
export function buildHealthSummaryResult(
  snapshot: PetRecReadSnapshot,
  section: "all" | "notes" | "weights" | "vaccines" | "appointments" = "all"
): PetRecToolExecutionResult {
  const petName = snapshot.pet.name;

  const notes = [...(snapshot.health.clinicalNotes || [])]
    .sort(
      (a, b) =>
        new Date(b.createdAt || b._creationTime || 0).getTime() -
        new Date(a.createdAt || a._creationTime || 0).getTime()
    )
    .slice(0, 6)
    .map((n) => ({
      content: n.content,
      author: n.author?.name || "Tutor/Vet",
      date: n.createdAt || (n._creationTime ? new Date(n._creationTime).toISOString() : null),
    }));

  const weights = [...(snapshot.health.weights || [])]
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, 5)
    .map((w) => ({ weightKg: w.weight, date: w.date, notes: w.notes || null }));

  const vaccines = (snapshot.health.vaccines || []).map((v) => ({
    name: v.name,
    applicationDate: v.applicationDate || null,
    nextDueDate: v.nextDueDate || null,
    veterinarian: v.veterinarian || null,
  }));

  const appointments = [...(snapshot.health.appointments || [])]
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
    .slice(0, 6)
    .map((a) => ({
      title: a.title,
      type: a.type,
      date: a.date,
      time: a.time,
      veterinarian: a.veterinarian || null,
      location: a.location || null,
    }));

  const data: Record<string, any> = {
    petName,
    currentWeightKg: snapshot.pet.weight || null,
    section,
  };
  if (section === "all" || section === "notes") data.recentClinicalNotes = notes;
  if (section === "all" || section === "weights") data.recentWeights = weights;
  if (section === "all" || section === "vaccines") data.vaccines = vaccines;
  if (section === "all" || section === "appointments") data.appointments = appointments;

  const parts: string[] = [`📋 *Saúde & Prontuário — ${petName}*`];
  if ((section === "all" || section === "weights") && snapshot.pet.weight) {
    parts.push(`⚖️ *Peso atual:* ${snapshot.pet.weight} kg`);
  }
  if ((section === "all" || section === "notes") && notes.length > 0) {
    parts.push(
      `📝 *Notas recentes:*\n${notes
        .slice(0, 3)
        .map((n) => `• ${n.content} _(${n.author})_`)
        .join("\n")}`
    );
  }
  if ((section === "all" || section === "vaccines") && vaccines.length > 0) {
    parts.push(
      `💉 *Vacinas:*\n${vaccines
        .slice(0, 4)
        .map((v) => `• *${v.name}* (aplicada: ${v.applicationDate || "?"}, reforço: ${v.nextDueDate || "—"})`)
        .join("\n")}`
    );
  }
  if ((section === "all" || section === "appointments") && appointments.length > 0) {
    parts.push(
      `🩺 *Compromissos:*\n${appointments
        .slice(0, 4)
        .map((a) => `• *${a.title}* em ${formatDateBrShort(a.date)} às ${a.time}`)
        .join("\n")}`
    );
  }

  return {
    ok: true,
    toolName: "get_health_summary",
    kind: "read",
    actionTaken: "health_summary_checked",
    humanSummary: parts.join("\n\n"),
    data,
  };
}

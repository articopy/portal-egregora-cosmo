import os
import random
import string
import logging

logger = logging.getLogger("asaas_service")

def get_asaas_api_key() -> str:
    key = os.getenv("ASAAS_API_KEY", "").strip().strip('"').strip("'")
    if key.startswith(r"\$"):
        return key[1:]
    return key

def get_asaas_api_url() -> str:
    return os.getenv("ASAAS_API_URL", "https://sandbox.asaas.com/v3").strip().strip('"').strip("'")

def generate_mock_id(prefix: str) -> str:
    random_str = "".join(random.choices(string.ascii_lowercase + string.digits, k=10))
    return f"{prefix}_{random_str}"

def create_customer(nome: str, email: str, cnpj_cpf: str, phone: str = None) -> str:
    """
    Creates a customer in Asaas.
    Returns the customer ID.
    """
    api_key = get_asaas_api_key()
    api_url = get_asaas_api_url()
    if not api_key:
        mock_id = generate_mock_id("cus")
        logger.warning(f"[Asaas Mock] Creating customer {nome}. ID: {mock_id}")
        return mock_id

    # Real implementation using requests
    import requests
    headers = {
        "access_token": api_key,
        "Content-Type": "application/json",
        "User-Agent": "CosmoAlmaTV/1.0"
    }
    clean_phone = "".join(filter(str.isdigit, phone)) if phone else None
    payload = {
        "name": nome,
        "email": email,
        "cpfCnpj": cnpj_cpf.replace(".", "").replace("/", "").replace("-", ""),
        "phone": clean_phone,
        "mobilePhone": clean_phone
    }
    try:
        response = requests.post(f"{api_url}/customers", json=payload, headers=headers)
        if response.status_code == 200:
            data = response.json()
            return data.get("id")
        else:
            logger.error(f"Error creating customer: {response.text}")
            raise Exception(f"Asaas Error: {response.text}")
    except Exception as e:
        logger.error(f"Exception creating customer: {str(e)}")
        raise e

def create_subscription(customer_id: str, value: float = 100.0) -> str:
    """
    Creates a subscription for the customer.
    Returns the subscription ID.
    """
    api_key = get_asaas_api_key()
    api_url = get_asaas_api_url()
    if not api_key:
        mock_id = generate_mock_id("sub")
        logger.warning(f"[Asaas Mock] Creating subscription of R$ {value} for {customer_id}. ID: {mock_id}")
        return mock_id

    import requests
    headers = {
        "access_token": api_key,
        "Content-Type": "application/json",
        "User-Agent": "CosmoAlmaTV/1.0"
    }
    # Vencimento todo dia 10
    from datetime import datetime, timedelta
    today = datetime.now()
    if today.day > 10:
        # Next month day 10
        if today.month == 12:
            next_due = datetime(today.year + 1, 1, 10)
        else:
            next_due = datetime(today.year, today.month + 1, 10)
    else:
        next_due = datetime(today.year, today.month, 10)

    payload = {
        "customer": customer_id,
        "billingType": "UNDEFINED", # Boleto + Pix
        "value": value,
        "nextDueDate": next_due.strftime("%Y-%m-%d"),
        "cycle": "MONTHLY"
    }
    try:
        response = requests.post(f"{api_url}/subscriptions", json=payload, headers=headers)
        if response.status_code == 200:
            data = response.json()
            return data.get("id")
        else:
            logger.error(f"Error creating subscription: {response.text}")
            raise Exception(f"Asaas Error: {response.text}")
    except Exception as e:
        logger.error(f"Exception creating subscription: {str(e)}")
        raise e

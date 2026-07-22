import asyncio
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorGridFSBucket
from app.core.config import settings

_mongo_clients = {}

def get_mongo_client():
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = None
        
    if loop not in _mongo_clients or _mongo_clients[loop] is None:
        _mongo_clients[loop] = AsyncIOMotorClient(settings.MONGODB_URL)
    return _mongo_clients[loop]

def get_mongo_db():
    client = get_mongo_client()
    return client[settings.MONGODB_DB_NAME]

def get_gridfs_bucket():
    db = get_mongo_db()
    return AsyncIOMotorGridFSBucket(db)
